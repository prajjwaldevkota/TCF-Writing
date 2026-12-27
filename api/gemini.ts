import { limitedBody } from "../server/requestBody.js";
import { reviewAccount } from "../server/reviewAuth.js";
import { prepareReview } from "../server/reviewSubmission.js";
import { VERIFICATION_MODEL } from "../server/geminiModels.js";
import { reviewTransport } from "../server/reviewTransport.js";
import { readDirectCache, saveReviewCache, verificationKey } from "../server/reviewCache.js";
import { type EvaluationJob, getJob, hash, json, UUID, cacheFingerprint } from "../server/evaluationJobs.js";
import { safeParseGeminiJson } from "../src/services/aiJson.js";
import { verifyCorrections } from "../src/services/correctionVerification.js";
import { validatePedagogicalAssessment } from "../src/services/pedagogicalAssessment.js";
import type { AIEvaluation } from "../src/types/aiEvaluation.js";

export const config = { maxDuration: 300 };
function parseCandidate(payload: any) {
  const candidate = payload?.candidates?.[0];
  if (payload?.promptFeedback?.blockReason || candidate?.finishReason !== "STOP") throw new Error("incomplete_review");
  return safeParseGeminiJson(candidate.content.parts.filter((p: any) => !p.thought).map((p: any) => p.text).join(""));
}

export async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") return json({error:"method_not_allowed"},405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({error:"forbidden"},403);
  const user = await reviewAccount(request);
  if (user instanceof Response) return user;
  const text = await limitedBody(request,200_000).catch(() => null);
  if (text === null) return json({error:"request_too_large"},413);
  let body;
  try { body = JSON.parse(text); } catch { return json({error:"invalid_request"},400); }
  let review = prepareReview(body?.submission);
  if (!review || body.request || body.model) return json({error:"invalid_submission"},400);
  let requestedModel = review.model;
  let modelName = requestedModel;
  let keySource: "primary"|"backup" = "primary";
  let existing: EvaluationJob | undefined;
  let payload;
  let gradeHit = false;
  const started = Date.now();
  try {
    if (body.job) {
      if (!UUID.test(body.job.id) || !UUID.test(body.job.token)) return json({error:"invalid_job"},400);
      const job = await getJob(body.job.id);
      if (!job || job.user_id !== user.id || job.token_hash !== hash(body.job.token)) return json({error:"not_found"},404);
      if (job.status !== "completed") return json({error:"job_conflict"},409);
      if (job.input.request) {
        // A job accepted before the migration used the old provider envelope.
        const contents = job.input.request.contents as {parts:{text:string}[]}[];
        const original = JSON.parse(contents[0].parts[0].text);
        if (original.feedback_language !== review.language || !Array.isArray(original.tasks) ||
            original.tasks.length !== review.keys.length || !review.keys.every(key =>
              original.tasks.some((t: any) => t.key === key && t.answer === review!.submission.answers[key] &&
                cacheFingerprint("", t.requirement, "") === cacheFingerprint("", review!.result.combination.tasks[key], ""))))
          return json({error:"job_conflict"},409);
      } else {
        const snapshot = prepareReview(job.input.submission, job.input.combination);
        if (!snapshot) return json({error:"invalid_submission"},400);
        if (cacheFingerprint("",snapshot.submission,"") !== cacheFingerprint("",review.submission,""))
          return json({error:"job_conflict"},409);
        review = snapshot;
      }
      existing = job;
      gradeHit = !!job.cache_expires_at;
      payload = job.response;
      modelName = job.model || job.input.model;
      requestedModel = job.input.model;
      keySource = job.key_source === "backup" ? "backup" : "primary";
    } else if (body.force !== true) {
      existing = await readDirectCache(user.id, review);
      if (existing) {
        gradeHit = true;
        payload = existing.response;
        modelName = existing.model || requestedModel;
        keySource = existing.key_source === "backup" ? "backup" : "primary";
      }
    }
    const {result, keys: activeTaskKeys, language: feedbackLanguage, rubricVersion} = review;
    const validate = (value: unknown) => {
      try {
        const assessment = validatePedagogicalAssessment(parseCandidate(value),activeTaskKeys,result,true,modelName);
        return assessment.feedback_language === feedbackLanguage ? assessment : null;
      } catch { return null; }
    };
    let assessment = payload ? validate(payload) : null;
    // A direct lookup may find an old, invalid first pass. Treat it as a miss.
    // A queued job must never start a second grading request in this endpoint.
    if (!body.job && !assessment) {
      existing = undefined;
      gradeHit = false;
      const single = activeTaskKeys.length === 1;
      const deadline = started + (single ? 220_000 : 180_000);
      const attempt = await reviewTransport(request, review.request, requestedModel, "grading", deadline, single);
      if (!attempt) return json({error:"grading_unavailable"},503);
      if (!attempt.response.ok) return attempt.response;
      modelName = attempt.model;
      keySource = attempt.response.headers.get("X-TCF-Key-Source") === "backup" ? "backup" : "primary";
      payload = await attempt.response.json();
      assessment = validate(payload);
    }
    if (!assessment) return json({error:"invalid_assessment"},422);
    const deadline = Math.min(started + 280_000,Date.now()+120_000);
    let checked: { key: string; verdict: unknown } | undefined;
    let verificationHit = false;
    await verifyCorrections(assessment,result,activeTaskKeys,async verification => {
      const key = verificationKey(modelName, verification, rubricVersion);
      const saved = (existing?.response as { verification?: typeof checked } | undefined)?.verification;
      if (saved?.key === key) {
        verificationHit = true;
        return saved.verdict;
      }
      const attempt = await reviewTransport(request, verification, VERIFICATION_MODEL, "verification", deadline, activeTaskKeys.length === 1);
      if (attempt?.response.ok) {
        checked = { key, verdict: parseCandidate(await attempt.response.json()) };
        return checked.verdict;
      }
      throw new Error("verification_unavailable");
    });
    const promptHash = hash(JSON.stringify(review.submission));
    const tasks: AIEvaluation["tasks"] = {};
    for (const key of activeTaskKeys) {
      const task = assessment.tasks[key]!;
      tasks[key] = {
        task_key: key,
        task_name: key,
        score: null,
        estimated_level: null,
        general_feedback: task.feedback,
        mistakes: task.mistakes,
        c1_c2_model_answer: task.model_answer,
      };
    }
    const evaluation: AIEvaluation = {
      id: `eval_${Date.now()}`,
      created_at: new Date().toISOString(),
      evaluated_tasks: activeTaskKeys,
      estimated_cefr_level: null,
      overall_score: null,
      overall_feedback:
        feedbackLanguage === "en"
          ? "This assessment is not official."
          : "Cette évaluation n\u2019est pas officielle.",
      key_source: keySource,
      model: modelName,
      requested_model: requestedModel,
      rubric_version: rubricVersion,
      prompt_hash: promptHash,
      pedagogical: assessment,
      tasks,
    };
    const verified = activeTaskKeys.every(key => !result.answers[key]?.trim() || assessment.tasks[key]?.corrections_checked);
    if (!verificationHit && (!existing || checked)) {
      await saveReviewCache(user.id, review, existing, payload, modelName, keySource, verified ? checked : undefined);
    }
    return json(evaluation, 200, { "X-TCF-Cache": verificationHit ? "hit" : gradeHit ? "grade" : "miss" });
  } catch { return json({error:"review_unavailable"},502); }
}
export default { fetch: handler };
