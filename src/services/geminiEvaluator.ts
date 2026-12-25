import { RUBRIC_VERSION } from "../utils/reviewVersion";
import { supabase } from "../lib/supabase";
import { queueEvaluation } from "./evaluationJobs";
import { createLogRequestId } from "./errorLogging";
import type { AIEvaluation } from "../types/aiEvaluation";
import type { ExamResult } from "../types/exam";
import { submissionData } from "../utils/reviewSubmission";

export interface ReviewResult {
  review: AIEvaluation;
  afterSave?: () => Promise<void>;
}

export async function requestReview(result: ExamResult, submission: ReturnType<typeof submissionData>,
  fingerprint: string, force: boolean, owner?: string): Promise<ReviewResult> {
  const queued = await queueEvaluation({ result, request: submission, fingerprint, model: "server-v1",
    force, owner, language: submission.language, rubricVersion: RUBRIC_VERSION });
  const session = (await supabase?.auth.getSession())?.data.session;
  const en = submission.language === "en";
  if (!session?.access_token || (owner && session.user.id !== owner)) throw new Error(en
    ? "Sign in again to request feedback." : "Reconnectez-vous pour demander une correction.");
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("tcf-review-queued", { detail: {
      submissionId: result.id, owner, retryAttempt: 0,
      stage: queued ? "verifying" : "grading",
    } }));
  const id = createLogRequestId();
  const response = await fetch("/api/gemini", {
    method: "POST", headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json", "X-TCF-Request-ID": id },
    body: JSON.stringify({ submission, job: queued?.job, ...(!queued && force && { force: true }) }), signal: AbortSignal.timeout(295_000),
  });
  if (!response.ok) {
    if (response.status === 422 || response.status === 409) queued?.rejectCache();
    throw new Error((en ? "The review could not finish. Your writing is saved." : "La correction n’a pas abouti. Votre rédaction est sauvegardée.") + " (" + response.status + ", " + id + ")");
  }
  const review: AIEvaluation = await response.json();
  return { review, afterSave: queued?.acceptCache };
}
