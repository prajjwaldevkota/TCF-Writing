import type { AIEvaluation } from "../types/aiEvaluation";
import type { TaskKey } from "../types/exam";

export function taskGrade(review: AIEvaluation | undefined | null, key: TaskKey) {
  if (!review?.pedagogical) return review?.tasks?.[key]?.estimated_level ?? null;
  const task = review.pedagogical.tasks[key];
  if (!task?.range) return null;
  const { lower, upper } = task.range;
  return task.best_estimate ?? (lower === upper ? lower : `${lower}–${upper}`);
}
