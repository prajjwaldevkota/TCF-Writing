import { RUBRIC_VERSION } from "../utils/reviewVersion";
import type { ExamResult } from "../types/exam";
import type { ReviewResult } from "./geminiEvaluator";
import { savedGeminiReview } from "../utils/reviewState";
import { instructionFingerprint, submissionData } from "../utils/reviewSubmission";
import { requestReview } from "./geminiEvaluator";
import { pendingEvaluationJobMatches } from "./evaluationJobs";
const pending = new Map<string, Promise<ReviewResult>>();
function inputFor(result: ExamResult) {
  return submissionData(result, localStorage.getItem("tcf_language") === "en" ? "en" : "fr");
}
export async function resumeSubmissionReview(result: ExamResult, owner?: string): Promise<ReviewResult | null> {
  const submission = inputFor(result);
  // Old pending references used a different fingerprint. Never send that preference.
  for (const prior of [submission, { ...submission, useNova: true }]) {
    const fingerprint = await instructionFingerprint(JSON.stringify(prior));
    if (pendingEvaluationJobMatches(result.id, "server-v1", fingerprint, owner))
      return reviewSubmission(result, true, owner, submission, fingerprint);
  }
  return null;
}
export async function reviewSubmission(
  result: ExamResult,
  force = false,
  owner?: string,
  submission = inputFor(result),
  pendingFingerprint?: string,
): Promise<ReviewResult> {
  const hash = pendingFingerprint ?? await instructionFingerprint(JSON.stringify(submission));
  const saved = savedGeminiReview(result);
  if (!force && saved?.prompt_hash === hash && saved.rubric_version === RUBRIC_VERSION) return { review: saved };
  const key = JSON.stringify([owner, result.id, hash]);
  const running = pending.get(key);
  if (running) return running;
  const request = requestReview(result, submission, hash, force, owner);
  pending.set(key, request);
  try {
    return await request;
  } finally {
    pending.delete(key);
  }
}
