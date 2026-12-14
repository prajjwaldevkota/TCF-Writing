import { RUBRIC_VERSION } from "../utils/reviewVersion";
import type { ExamResult } from "../types/exam";
import type { ReviewResult } from "./geminiEvaluator";
import { savedGeminiReview } from "../utils/reviewState";
import { instructionFingerprint, submissionData } from "../utils/reviewSubmission";
import { requestReview } from "./geminiEvaluator";
import { pendingEvaluationJobMatches } from "./evaluationJobs";
import { novaExamEnabled } from "../utils/geminiSettings";
const pending = new Map<string, Promise<ReviewResult>>();
function inputFor(result: ExamResult, useNova: boolean) {
  const submission = submissionData(result, localStorage.getItem("tcf_language") === "en" ? "en" : "fr");
  return useNova && (submission.practiceTasks === null || submission.practiceTasks.length === 1) ? { ...submission, useNova: true } : submission;
}
export async function resumeSubmissionReview(result: ExamResult, owner?: string): Promise<ReviewResult | null> {
  const useNova = novaExamEnabled(owner);
  // A settings change only affects new jobs. Resume either saved preference.
  for (const preference of [useNova, !useNova]) {
    const submission = inputFor(result, preference);
    const fingerprint = await instructionFingerprint(JSON.stringify(submission));
    if (pendingEvaluationJobMatches(result.id, "server-v1", fingerprint, owner))
      return reviewSubmission(result, true, owner, submission);
  }
  return null;
}
export async function reviewSubmission(
  result: ExamResult,
  force = false,
  owner?: string,
  submission = inputFor(result, novaExamEnabled(owner)),
): Promise<ReviewResult> {
  const hash = await instructionFingerprint(JSON.stringify(submission));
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
