import type { ExamCombination, TaskKey } from "../types/exam.js";

export function topicAvailable(combination: ExamCombination, selection: TaskKey | "exam"): boolean {
  if (selection === "exam")
    return topicAvailable(combination, "task1") && topicAvailable(combination, "task2") && topicAvailable(combination, "task3");
  const task = combination.tasks[selection];
  return Boolean(task?.instruction?.trim() &&
    (selection !== "task3" || (task.document1?.trim() && task.document2?.trim())));
}
