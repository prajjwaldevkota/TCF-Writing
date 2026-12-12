import { useEffect, useState } from "react";
import { loadQuestionCatalog } from "./questionCatalog";
import type { TaskKey } from "../types/exam";
import {
  detectTopicTheme,
  questionEntries,
  type QuestionEntry,
  type TopicThemeKey,
} from "./practice";

export interface TopicIndexMeta {
  theme: TopicThemeKey;
  searchByTask: Record<TaskKey | "exam", string>;
}

let cachedEntries: QuestionEntry[] | null = null;
let pendingPromise: Promise<QuestionEntry[]> | null = null;
const metaCache = new WeakMap<QuestionEntry, TopicIndexMeta>();

function computeMeta(entry: QuestionEntry): TopicIndexMeta {
  const existing = metaCache.get(entry);
  if (existing) return existing;

  const t1 = `${entry.combination.tasks.task1.title || ""} ${entry.combination.tasks.task1.instruction}`.toLocaleLowerCase();
  const t2 = `${entry.combination.tasks.task2.title || ""} ${entry.combination.tasks.task2.instruction}`.toLocaleLowerCase();
  const t3 = `${entry.combination.tasks.task3.title || ""} ${entry.combination.tasks.task3.instruction}`.toLocaleLowerCase();
  const exam = `${t1} ${t2} ${t3}`;

  const meta: TopicIndexMeta = {
    theme: detectTopicTheme(exam),
    searchByTask: {
      task1: t1,
      task2: t2,
      task3: t3,
      exam,
    },
  };
  metaCache.set(entry, meta);
  return meta;
}

export function getTopicMeta(entry: QuestionEntry): TopicIndexMeta {
  return computeMeta(entry);
}

export function loadQuestions(): Promise<QuestionEntry[]> {
  if (cachedEntries) return Promise.resolve(cachedEntries);
  if (!pendingPromise) {
    pendingPromise = loadQuestionCatalog()
      .then((catalog) => {
        const entries = questionEntries(catalog);
        cachedEntries = entries;
        return entries;
      })
      .catch((err) => {
        pendingPromise = null;
        throw err;
      });
  }
  return pendingPromise;
}

export function useQuestions(enabled = true): {
  questions: QuestionEntry[];
  loading: boolean;
  error: boolean;
  retry: () => void;
} {
  const [questions, setQuestions] = useState<QuestionEntry[]>(
    () => cachedEntries || [],
  );
  const [loading, setLoading] = useState<boolean>(() => enabled && !cachedEntries);

  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(false);
    if (!enabled) return;
    if (cachedEntries) {
      setQuestions(cachedEntries);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    loadQuestions()
      .then((entries) => {
        if (active) {
          setQuestions(entries);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) { setLoading(false); setError(true); }
      });
    return () => {
      active = false;
    };
  }, [enabled, attempt]);

  return { questions, loading, error, retry: () => setAttempt(value => value + 1) };
}
