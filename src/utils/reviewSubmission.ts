import type { ExamResult, TaskKey } from '../types/exam.js';
/**
 * Determine which tasks were actively practiced / attempted
 */
export function getActiveEvaluatedTasks(result: ExamResult): TaskKey[] {
  if (result.isPracticeMode) {
    if (result.practiceTasks && result.practiceTasks.length > 0) {
      return result.practiceTasks as TaskKey[];
    }
    if (result.practiceTask) {
      const keys =
        typeof result.practiceTask === "string"
          ? (result.practiceTask.split(",").map((s) => s.trim()) as TaskKey[])
          : [result.practiceTask as TaskKey];
      if (keys.length > 0) return keys;
    }
    // Fallback: check which tasks have non-empty text
    const filled = (["task1", "task2", "task3"] as TaskKey[]).filter((k) =>
      Boolean(result.answers[k]?.trim()),
    );
    return filled.length > 0 ? filled : ["task1"];
  }

  // Full Exam: evaluate all tasks
  return ["task1", "task2", "task3"];
}

export async function instructionFingerprint(systemPrompt:string) {
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(systemPrompt));
 return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function submissionData(result: ExamResult, language: "en" | "fr") {
  return {
    year: result.year, month: result.month, combinationNumber: result.combination.combinationNumber || result.combination.combination,
    answers: { task1: result.answers.task1 || "", task2: result.answers.task2 || "", task3: result.answers.task3 || "" }, language, practiceTasks: result.isPracticeMode ? getActiveEvaluatedTasks(result) : null,
  };
}
