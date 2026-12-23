import type { ExamResult, TaskKey } from "../types/exam";
import { mockProjectionEligibility } from "../services/pedagogicalAssessment";
import { resultTimestamp, TASK_INFO, TASK_KEYS } from "./practice";

export function studyCoach(submissions: ExamResult[]) {
  const seen = new Set<string | ExamResult>();
  const history = [...submissions].sort((a, b) => resultTimestamp(b) - resultTimestamp(a)).filter(s => {
    const id = s.id || s;
    if (seen.has(id) || !resultTimestamp(s)) return false;
    seen.add(id);
    return true;
  });
  const mocks = history.flatMap(result => {
    const range = result.aiEvaluation?.pedagogical?.mock_projection;
    const evaluated = result.aiEvaluation?.evaluated_tasks;
    if (evaluated && !TASK_KEYS.every(key => evaluated.includes(key))) return [];
    if (!range || !Number.isInteger(range.lower) || !Number.isInteger(range.upper) ||
        range.lower < 3 || range.upper > 10 || range.lower >= range.upper || range.upper - range.lower > 2 ||
        !mockProjectionEligibility(result, TASK_KEYS).eligible) return [];
    return [{ result, range, band: range.lower >= 7 ? "met" : range.upper >= 7 ? "overlap" : "below" }];
  }).slice(0, 10);
  const patterns = new Map<string, {
    name: string; sessions: Set<ExamResult>; tasks: Record<TaskKey, number>;
    original: string; correction: string; result: ExamResult;
  }>();
  let reviewed = 0;
  for (const result of history) {
    if (reviewed === 10) break;
    let checked = false;
    for (const key of TASK_KEYS) {
      const feedback = result.aiEvaluation?.pedagogical?.tasks?.[key];
      if (!feedback?.corrections_checked || feedback.corrections_incomplete ||
          !Array.isArray(feedback.mistakes) || !result.answers[key]?.trim()) continue;
      checked = true;
      const counted = new Set<string>();
      for (const m of feedback.mistakes) {
        if (m?.kind !== "error" || typeof m.original_text !== "string" || typeof m.corrected_text !== "string" ||
            !m.original_text.trim() || !m.corrected_text.trim() ||
            !result.answers[key].includes(m.original_text) || m.original_text.trim() === m.corrected_text.trim()) continue;
        const name = (typeof m.error_type === "string" && m.error_type.trim()) || m.category;
        if (!name || typeof name !== "string") continue;
        const id = name.normalize("NFC").toLowerCase().replace(/[\s_-]+/gu, " ");
        if (counted.has(id)) continue;
        counted.add(id);
        const pattern = patterns.get(id) ?? {
          name, sessions: new Set<ExamResult>(), tasks: { task1: 0, task2: 0, task3: 0 },
          original: m.original_text, correction: m.corrected_text, result,
        };
        pattern.sessions.add(result);
        pattern.tasks[key]++;
        patterns.set(id, pattern);
      }
    }
    if (checked) reviewed++;
  }
  const recurring = [...patterns.values()].filter(p => p.sessions.size >= 2)
    .sort((a,b) => b.sessions.size - a.sessions.size).slice(0, 3);
  const priority = [...TASK_KEYS].sort((a,b) => {
    const counts = recurring[0]?.tasks;
    return (counts ? counts[b] - counts[a] : 0) ||
      history.filter(s => s.answers[a]?.trim()).length - history.filter(s => s.answers[b]?.trim()).length;
  });
  return { mocks, recurring, reviewed, priority };
}

export function dailyPlan(priority: TaskKey[], minutes: number, drill: boolean, phrases: boolean, days: number | null) {
  if (minutes >= 60 && days !== null && days >= 1 && days <= 7)
    return { task: "exam" as const, drill: false, phrases: false };
  const task = priority.find(key => TASK_INFO[key].minutes <= minutes) ?? "task1";
  const extra = minutes - TASK_INFO[task].minutes;
  const review = drill && extra >= 5;
  return { task, drill: review, phrases: phrases && extra >= (review ? 10 : 5) };
}
