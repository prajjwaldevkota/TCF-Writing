import { readFileSync } from "node:fs";
import type { ExamResult, QuestionsDB, TaskKey } from "../src/types/exam.js";
import { buildEvaluationInstructions } from "../src/services/evaluationInstructions.js";
import { topicAvailable } from "../src/utils/topicEligibility.js";
import { MODEL_IDS, NOVA_MODEL } from "./geminiModels.js";

const catalog: QuestionsDB = JSON.parse(readFileSync("src/data/questions.json", "utf8"));
const tasks: TaskKey[] = ["task1", "task2", "task3"];
export function prepareReview(data: any, savedCombination?: ExamResult["combination"], isAdmin = false) {
  if (!data || typeof data.year !== "string" || typeof data.month !== "string" ||
      !Number.isSafeInteger(data.combinationNumber) || !["fr","en"].includes(data.language) ||
      !data.answers || tasks.some(key => typeof data.answers[key] !== "string")) return null;
  const choices = catalog[data.year]?.[data.month];
  const combination = savedCombination || (Array.isArray(choices) && choices.find(item => (item.combinationNumber || item.combination) === data.combinationNumber));
  if (!combination) return null;
  const practice = data.practiceTasks !== null;
  if (practice && (!Array.isArray(data.practiceTasks) || !data.practiceTasks.length ||
      data.practiceTasks.length > 3 || new Set(data.practiceTasks).size !== data.practiceTasks.length ||
      data.practiceTasks.some((key: TaskKey) => !tasks.includes(key)))) return null;
  const keys: TaskKey[] = practice ? data.practiceTasks : tasks;
  if (!keys.every(key => topicAvailable(combination, key))) return null;
  const answers = { task1: data.answers.task1, task2: data.answers.task2, task3: data.answers.task3 };
  const result: ExamResult = { year: data.year, month: data.month, combination, answers, isPracticeMode: practice,
    timeUsedSeconds: 0, wordCounts: { task1: 0, task2: 0, task3: 0 } };
  const language: "en" | "fr" = data.language;
  const { systemPrompt, userPrompt, generationConfig, rubricVersion } = buildEvaluationInstructions(result, keys, language);
  const request = { systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }], generationConfig };
  const preferred = process.env.GEMINI_MODEL?.trim() || "";
  const useNova = isAdmin && data.useNova === true && (!practice || keys.length === 1);
  const model = useNova && !practice ? NOVA_MODEL : practice && MODEL_IDS.includes(preferred) ? preferred : MODEL_IDS[0];
  const submission = { year: result.year, month: result.month, combinationNumber: data.combinationNumber, answers, language, practiceTasks: practice ? keys : null, ...(useNova ? { useNova: true } : {}) };
  return { result, keys, request, model, language, rubricVersion, submission };
}
