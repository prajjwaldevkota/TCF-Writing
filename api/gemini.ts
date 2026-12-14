import { limitedBody } from "../server/requestBody.js";
import { reviewAccount } from "../server/reviewAuth.js";
import { prepareReview } from "../server/reviewSubmission.js";
import { callProvider } from "../server/providerTransport.js";
import { allowsNovaFallback, fallbackModels, MODEL_IDS, NOVA_MODEL } from "../server/geminiModels.js";
import { getJob, hash, json, UUID, cacheFingerprint } from "../server/evaluationJobs.js";
import { safeParseGeminiJson } from "../src/services/aiJson.js";
import { verifyCorrections } from "../src/services/correctionVerification.js";
import { validatePedagogicalAssessment } from "../src/services/pedagogicalAssessment.js";
import { gradingAttemptMs } from "../server/geminiRequest.js";
import type { AIEvaluation } from "../src/types/aiEvaluation.js";

export const config = { maxDuration: 300 };
function parseCandidate(payload: any) {
  const candidate = payload?.candidates?.[0];
  if (payload?.promptFeedback?.blockReason || candidate?.finishReason !== "STOP") throw new Error("incomplete_review");
  return safeParseGeminiJson(candidate.content.parts.filter((p: any) => !p.thought).map((p: any) => p.text).join(""));
}

export async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") return json({error:"method_not_allowed"},405);
  const user = await reviewAccount(request);
  if (user instanceof Response) return user;
  const text = await limitedBody(request,200_000).catch(() => null);
  if (text === null) return json({error:"request_too_large"},413);
  let body;
  try { body = JSON.parse(text); } catch { return json({error:"invalid_request"},400); }
  let review = prepareReview(body?.submission, undefined, user.isAdmin);
  if (!review || body.request || body.model) return json({error:"invalid_submission"},400);
  let requestedModel = review.model;
  let modelName = requestedModel;
  let keySource: "primary"|"backup" = "primary";
  let payload;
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
        if (cacheFingerprint("",job.input.submission,"") !== cacheFingerprint("",review.submission,""))
          return json({error:"job_conflict"},409);
        const snapshot = prepareReview(job.input.submission,job.input.combination, user.isAdmin);
        if (!snapshot) return json({error:"invalid_submission"},400);
        review = snapshot;
      }
      payload = job.response;
      modelName = job.model || job.input.model;
      requestedModel = job.input.model;
      keySource = job.key_source === "backup" ? "backup" : "primary";
    } else {
      const single = review.keys.length === 1;
      const deadline = started + (single ? 150_000 : 180_000);
      const models = fallbackModels(requestedModel);
      while (models.length) {
        const model = models.shift()!;
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;
        const response = await callProvider(request, { model, request: review.request, timeoutMs: remaining, attemptMs: gradingAttemptMs(model,single) });
        if (!response.ok) {
          if (response.headers.has("X-TCF-No-Retry") || ![404,429,502,503,504].includes(response.status)) return response;
          if (single && review.submission.useNova && allowsNovaFallback(model, response.status))
            models.unshift(NOVA_MODEL);
          continue;
        }
        modelName = model;
        keySource = response.headers.get("X-TCF-Key-Source") === "backup" ? "backup" : "primary";
        payload = await response.json();
        break;
      }
    }
    if (!payload) return json({error:"grading_unavailable"},503);
    const {result, keys: activeTaskKeys, language: feedbackLanguage, rubricVersion} = review;
    let assessment;
    try {
      assessment = validatePedagogicalAssessment(parseCandidate(payload),activeTaskKeys,result,true,modelName);
      if (assessment.feedback_language !== feedbackLanguage) throw new Error("wrong_language");
    } catch {
      return json({error:"invalid_assessment"},422);
    }
    const deadline = Math.min(started + 280_000,Date.now()+120_000);
    const verificationModel = modelName === NOVA_MODEL && review.model !== NOVA_MODEL ? MODEL_IDS[0] : modelName;
    await verifyCorrections(assessment,result,activeTaskKeys,async verification => {
      for (const model of fallbackModels(verificationModel).slice(0,2)) {
        const remaining = deadline-Date.now();
        if (remaining <= 0) break;
        const response = await callProvider(request,{ model, stage: "verification", request: verification, timeoutMs: remaining });
        if (response.ok) return parseCandidate(await response.json());
        if (response.status !== 503) break;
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
    return json(evaluation);
  } catch { return json({error:"review_unavailable"},502); }
}
export default { fetch: handler };
