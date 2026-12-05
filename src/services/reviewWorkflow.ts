import { RUBRIC_VERSION } from "../utils/reviewVersion";
import type { ExamResult } from "../types/exam";
import type { AIEvaluation } from "../types/aiEvaluation";
import { savedGeminiReview } from "../utils/reviewState";
import { instructionFingerprint, submissionData } from "../utils/reviewSubmission";
import { requestReview } from "./geminiEvaluator";
import { pendingEvaluationJobMatches } from "./evaluationJobs";
const pending = new Map<string, Promise<AIEvaluation>>();
function inputFor(result: ExamResult) {
  return submissionData(result, localStorage.getItem("tcf_language") === "en" ? "en" : "fr");
}
export async function resumeSubmissionReview(result: ExamResult, owner?: string): Promise<AIEvaluation | null> {
  const fingerprint = await instructionFingerprint(JSON.stringify(inputFor(result)));
  if (!pendingEvaluationJobMatches(result.id, "server-v1", fingerprint, owner)) return null;
  return reviewSubmission(result, true, owner);
}
export async function reviewSubmission(
  result: ExamResult,
  force = false,
  owner?: string,
): Promise<AIEvaluation> {
  const submission = inputFor(result);
  const hash = await instructionFingerprint(JSON.stringify(submission));
  const saved = savedGeminiReview(result);
  if (!force && saved?.prompt_hash === hash && saved.rubric_version === RUBRIC_VERSION) return saved;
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
