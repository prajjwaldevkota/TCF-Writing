import type { WorkspaceStorage } from "./workspaceStorage";
import type {
  ExamAnswers,
  ExamCombination,
  ExamResult,
  QuestionsDB,
  TaskKey,
} from "../types/exam";

export const TASK_KEYS: TaskKey[] = ["task1", "task2", "task3"];

export type TopicThemeKey = "all" | "work" | "ecology" | "education" | "tech" | "society" | "culture";

export interface TopicTheme {
  key: TopicThemeKey;
  fr: string;
  en: string;
  icon: string;
}

export const TOPIC_THEMES: TopicTheme[] = [
  { key: "all", fr: "Tous les thèmes", en: "All themes", icon: "layers" },
  { key: "work", fr: "Travail et entreprise", en: "Work & career", icon: "briefcase" },
  { key: "ecology", fr: "Écologie et climat", en: "Environment & climate", icon: "leaf" },
  { key: "education", fr: "Éducation et jeunesse", en: "Education & youth", icon: "graduation" },
  { key: "tech", fr: "Numérique et IA", en: "Digital & AI", icon: "cpu" },
  { key: "society", fr: "Société et quotidien", en: "Society & daily life", icon: "users" },
  { key: "culture", fr: "Culture et loisirs", en: "Culture & leisure", icon: "compass" },
];

export function detectTopicTheme(text: string): TopicThemeKey {
  const lower = text.toLowerCase();
  if (/travail|emploi|entreprise|bureau|salaire|télétravail|profession|collègue|métier|recrutement|chômage|poste|carrière/i.test(lower)) {
    return "work";
  }
  if (/écolog|environn|climat|planète|déchet|recycl|pollut|énergie|vert|durable|nature|transport en commun|voiture|vélo/i.test(lower)) {
    return "ecology";
  }
  if (/écol|étudiant|professeur|universit|jeune|enfant|enseign|scolaire|diplôme|formation|langue|cours|apprentissage/i.test(lower)) {
    return "education";
  }
  if (/technolog|ordinat|téléphone|internet|numériq|intelligence artificielle|\bia\b|réseau social|écran|application|virtuel|robot/i.test(lower)) {
    return "tech";
  }
  if (/voyage|tourisme|vacance|livre|musée|art|cinéma|sport|loisir|festival|musique|culture|spectacle/i.test(lower)) {
    return "culture";
  }
  return "society";
}
export const TASK_INFO = {
  task1: {
    number: 1,
    fr: "Écrire un message",
    en: "Write a message",
    minutes: 15,
    min: 60,
    max: 120,
    color: "sage",
    description: "Un destinataire, un objectif, des détails précis.",
  },
  task2: {
    number: 2,
    fr: "Raconter une expérience",
    en: "Share an experience",
    minutes: 20,
    min: 120,
    max: 150,
    color: "sand",
    description: "Un récit structuré, des détails, votre point de vue.",
  },
  task3: {
    number: 3,
    fr: "Comparer et argumenter",
    en: "Compare and argue",
    minutes: 25,
    min: 120,
    max: 180,
    color: "lavender",
    description: "Deux documents, une comparaison, votre position.",
  },
} as const;
export interface QuestionEntry {
  id: string;
  year: string;
  month: string;
  combination: ExamCombination;
}
const MONTHS = [
  "janvier",
  "fevrier",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "aout",
  "septembre",
  "octobre",
  "novembre",
  "decembre",
];
export function questionEntries(data: QuestionsDB): QuestionEntry[] {
  return Object.entries(data)
    .flatMap(([year, months]) =>
      Object.entries(months).flatMap(([month, combinations]) =>
        combinations.map((combination) => ({
          id: `${year}-${month}-${combination.combinationNumber}`,
          year,
          month,
          combination,
        })),
      ),
    )
    .sort(
      (a, b) =>
        Number(b.year) - Number(a.year) ||
        MONTHS.indexOf(
          b.month
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase(),
        ) -
          MONTHS.indexOf(
            a.month
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase(),
          ) ||
        a.combination.combinationNumber - b.combination.combinationNumber,
    );
}
export interface PracticeSession extends QuestionEntry {
  sessionId: string;
  mode: "guided" | "exam";
  keys: TaskKey[];
  activeTask: TaskKey;
  answers: ExamAnswers;
  elapsedSeconds: number;
  runningSince: number | null;
  taskElapsedSeconds?: Partial<Record<TaskKey, number>>;
  taskRunningSince?: number | null;
  task3Outline?: { doc1: string; doc2: string; contrast: string; stance: string };
  savedAt: string;
  revisionOf?: string;
  previousAnswer?: string;
  priorities?: string[];
}
export const DRAFT_KEY = "tcf_practice_session_v2";
export const emptyAnswers = (): ExamAnswers => ({
  task1: "",
  task2: "",
  task3: "",
});
export function isPracticeSession(session: any): session is PracticeSession {
  return (
    !!session?.sessionId &&
    !!session.combination?.tasks &&
    Array.isArray(session.keys) &&
    session.keys.length > 0 &&
    session.keys.every((k: TaskKey) => TASK_KEYS.includes(k)) &&
    session.keys.includes(session.activeTask) &&
    TASK_KEYS.every(
      (k) =>
        typeof session.answers?.[k] === "string" &&
        typeof session.combination.tasks[k]?.instruction === "string" &&
        Number.isFinite(session.combination.tasks[k]?.minWords) &&
        Number.isFinite(session.combination.tasks[k]?.maxWords),
    ) &&
    ["guided", "exam"].includes(session.mode) &&
    Number.isFinite(session.elapsedSeconds) &&
    session.elapsedSeconds >= 0 &&
    (session.runningSince === null || Number.isFinite(session.runningSince)) &&
    typeof session.year === "string" &&
    typeof session.month === "string"
  );
}
export function draftStorage(store: WorkspaceStorage) {
  function loadPracticeSession(): PracticeSession | null {
    try {
      const session = JSON.parse(store.getItem(DRAFT_KEY) || "null");
      return isPracticeSession(session) ? session : null;
    } catch {
      return null;
    }
  }
  function savePracticeSession(session: PracticeSession): boolean {
    try {
      store.setItem(DRAFT_KEY, JSON.stringify(session));
      return true;
    } catch {
      return false;
    }
  }
  return { loadPracticeSession, savePracticeSession };
}
export function sessionElapsed(
  session: PracticeSession,
  now = Date.now(),
): number {
  return Math.max(
    0,
    session.elapsedSeconds +
      (session.runningSince != null
        ? Math.max(0, Math.floor((now - session.runningSince) / 1000))
        : 0),
  );
}
export function sessionTaskTimes(
  session: PracticeSession,
  now = Date.now(),
): Record<TaskKey, number> {
  const base = session.taskElapsedSeconds || {};
  const extra =
    session.runningSince != null && session.taskRunningSince != null
      ? Math.max(0, Math.floor((now - session.taskRunningSince) / 1000))
      : 0;
  return {
    task1: Math.max(0, (base.task1 || 0) + (session.activeTask === "task1" ? extra : 0)),
    task2: Math.max(0, (base.task2 || 0) + (session.activeTask === "task2" ? extra : 0)),
    task3: Math.max(0, (base.task3 || 0) + (session.activeTask === "task3" ? extra : 0)),
  };
}
export function makeSession(
  entry: QuestionEntry,
  task: TaskKey | "exam",
  revision?: ExamResult,
): PracticeSession {
  const key = task === "exam" ? "task1" : task;
  const started = task === "exam" ? Date.now() : null;
  return {
    ...entry,
    sessionId: crypto.randomUUID(),
    mode: task === "exam" ? "exam" : "guided",
    keys: task === "exam" ? [...TASK_KEYS] : [task],
    activeTask: key,
    answers: !revision ? emptyAnswers()
      : task === "exam" ? { ...emptyAnswers(), ...revision.answers }
      : { ...emptyAnswers(), [key]: revision.answers[key] },
    elapsedSeconds: 0,
    runningSince: started,
    ...(task === "exam" ? { taskElapsedSeconds: { task1: 0, task2: 0, task3: 0 }, taskRunningSince: started } : {}),
    savedAt: new Date().toISOString(),
    revisionOf: revision?.id,
    previousAnswer: task === "exam" ? undefined : revision?.answers[key],
    priorities: task === "exam" ? [] :
      revision?.aiEvaluation?.pedagogical?.tasks[key]?.priorities || [],
  };
}
export function resultTimestamp(result: ExamResult): number {
  if (result.createdAt) return Date.parse(result.createdAt) || 0;
  const date = result.date?.match(
    /(\d{2})\/(\d{2})\/(\d{4})(?:.*?(\d{2}):(\d{2}))?/,
  );
  if (date)
    return new Date(
      +date[3],
      +date[2] - 1,
      +date[1],
      +(date[4] || 0),
      +(date[5] || 0),
    ).getTime();
  return Date.parse(result.aiEvaluation?.created_at || result.date || "") || 0;
}
export function practicedKeys(result: ExamResult): TaskKey[] {
  if (result.isPracticeMode)
    return result.practiceTasks?.length
      ? result.practiceTasks
      : TASK_KEYS.filter((k) => result.answers[k]?.trim());
  return TASK_KEYS.filter((k) => result.answers[k]?.trim());
}
export interface CombinationProgress {
  tasks: Set<TaskKey>;
  mockCompleted: boolean;
  bestLevels?: Partial<Record<TaskKey, string>>;
}

const CEFR_RANK = ["A1 not achieved", "A1", "A2", "B1", "B2", "C1", "C2"];

export function combinationProgress(submissions: ExamResult[]) {
  const progress = new Map<string, CombinationProgress>();
  for (const result of submissions) {
    const answered = practicedKeys(result).filter(key => result.answers[key]?.trim());
    if (!answered.length) continue;
    const id = `${result.year}-${result.month}-${result.combination.combinationNumber}`;
    const record = progress.get(id) ?? { tasks: new Set<TaskKey>(), mockCompleted: false, bestLevels: {} };
    for (const key of answered) {
      record.tasks.add(key);
      const taskFeedback = result.aiEvaluation?.pedagogical?.tasks?.[key];
      const level = taskFeedback?.best_estimate || taskFeedback?.range?.lower;
      if (level && CEFR_RANK.includes(level)) {
        const prev = record.bestLevels?.[key];
        if (!prev || CEFR_RANK.indexOf(level) > CEFR_RANK.indexOf(prev)) {
          (record.bestLevels ??= {})[key] = level;
        }
      }
    }
    if (!result.isPracticeMode && TASK_KEYS.every(key => answered.includes(key))) {
      record.mockCompleted = true;
    }
    progress.set(id, record);
  }
  return progress;
}

export function practiceSummary(submissions: ExamResult[], now = new Date()) {
  const counts = Object.fromEntries(
    TASK_KEYS.map((k) => [
      k,
      submissions.filter((s) => practicedKeys(s).includes(k)).length,
    ]),
  ) as Record<TaskKey, number>;
  const nextTask = [...TASK_KEYS].sort((a, b) => counts[a] - counts[b])[0];
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now);
    day.setDate(day.getDate() - 6 + i);
    return {
      date: day,
      count: submissions.filter(
        (s) =>
          new Date(resultTimestamp(s)).toDateString() === day.toDateString(),
      ).length,
    };
  });
  const latestProjection = [...submissions]
    .sort((a, b) => resultTimestamp(b) - resultTimestamp(a))
    .find((s) => s.aiEvaluation?.pedagogical?.mock_projection);
  return {
    counts,
    nextTask,
    days,
    weekCount: days.reduce((n, d) => n + d.count, 0),
    latestProjection,
  };
}
export function formatSessionDate(
  result: ExamResult,
  language: string,
): string {
  const timestamp = resultTimestamp(result);
  return timestamp
    ? new Intl.DateTimeFormat(language === "en" ? "en-CA" : "fr-CA", {
        month: "short",
        day: "numeric",
      }).format(timestamp)
    : result.date || "—";
}
