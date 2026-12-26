import type { AIEvaluation } from "../types/aiEvaluation";
import type { ExamResult } from "../types/exam";
// Continue to display assessments saved by retired providers.
const LEGACY_MODELS = ["DeepSeek-V4.1-Flash-1214", "global.amazon.nova-2-lite-v1:0"];
export function savedGeminiReview(result: ExamResult): AIEvaluation | null {
  return (
    result.dualAiEvaluation?.gemini ??
    (result.aiEvaluation?.model?.startsWith("gemini") || LEGACY_MODELS.includes(result.aiEvaluation?.model ?? "") ? result.aiEvaluation ?? null : null)
  );
}
/** Retain historical reviews, but never combine a new Gemini assessment with them. */
export function withGeminiReview(
  result: ExamResult,
  review: AIEvaluation,
): ExamResult {
  return {
    ...result,
    aiEvaluation: review,
    ...(result.dualAiEvaluation && { dualAiEvaluation: { ...result.dualAiEvaluation, gemini: review } }),
  };
}

/** Keep practice context inside the existing feedback column; no database migration. */
export function feedbackWithContext(result: ExamResult) {
  return {
    ...result.aiEvaluation,
    practice_context: {
      isPracticeMode: !!result.isPracticeMode,
      practiceTasks: result.practiceTasks,
      practiceTask: result.practiceTask,
      allocatedMinutes: result.allocatedMinutes,
      taskTimeSeconds: result.taskTimeSeconds,
      revisionOf: result.revisionOf,
      createdAt: result.createdAt,
      combination: result.combination,
    },
  };
}
