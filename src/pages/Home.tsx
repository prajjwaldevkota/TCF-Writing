import React, { useState } from "react";
import {
  ArrowRight,
  Clock3,
  RotateCcw,
  Shuffle,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import type { ExamResult, TaskKey } from "../types/exam";
import {
  type CombinationProgress,
  PracticeSession,
  QuestionEntry,
  TASK_INFO,
  TASK_KEYS,
} from "../utils/practice";
import { useWorkspace } from "../context/WorkspaceContext";
import { drawPracticeCombination } from "../utils/randomCombination";
import { loadQuestions } from "../utils/questionsLoader";
import { normalizeParagraphText } from "../utils/cleanText";
import { SessionList } from "../components/SessionList";
import { CorrectionDrill } from "../components/CorrectionDrill";
import { CombinationStatus } from "../components/CombinationStatus";

export const Home: React.FC<{
  progressBySet: Map<string, CombinationProgress>;
  name: string;
  submissions: ExamResult[];
  draft: PracticeSession | null;
  onResume: () => void;
  onPractice: (task: TaskKey | "exam") => void;
  onLibrary: (task: TaskKey | "exam") => void;
  onProgress: () => void;
  onStart: (entry: QuestionEntry, task: TaskKey | "exam") => void;
  onOpen: (s: ExamResult) => void;
}> = ({
  progressBySet,
  name,
  submissions,
  draft,
  onResume,
  onPractice,
  onLibrary,
  onStart,
  onOpen,
}) => {
  const { store } = useWorkspace();
  const { language } = useLanguage();
  const en = language === "en";
  const [selected, setSelected] = useState<QuestionEntry | null>(null);
  const progress = selected ? progressBySet.get(selected.id) : undefined;
  const [drawError, setDrawError] = useState(false);
  const [hasDrill, setHasDrill] = useState(false);

  const draw = async () => {
    try {
      const pool = await loadQuestions();
      setSelected(drawPracticeCombination(pool, progressBySet, store));
      setDrawError(false);
    } catch {
      setDrawError(true);
    }
  };

  return (
    <div className="page-enter calm-home">
      <div className="calm-home-head">
        <h1>
          {name
            ? (en ? "Hello, " : "Bonjour, ") + name.split(" ")[0]
            : en ? "Writing practice" : "Expression écrite"}
        </h1>
        <button
          type="button"
          className="button secondary random-combination-button"
          onClick={draw}
        >
          <Shuffle size={15} />
          {selected
            ? en ? "Shuffle again" : "Autre série"
            : en ? "Random set" : "Série au hasard"}
        </button>
      </div>

      {draft && (
        <div className="resume-banner">
          <span className="resume-icon">
            <RotateCcw size={18} />
          </span>
          <div>
            <strong>
              {en ? "Continue your saved draft" : "Reprendre votre brouillon"}
            </strong>
            <p>
              {draft.mode === "exam"
                ? en ? "Full mock exam" : "Examen blanc"
                : `${en ? "Task" : "Tâche"} ${TASK_INFO[draft.activeTask].number}`}{" "}
              · {draft.month} {draft.year}
            </p>
          </div>
          <button className="button primary" onClick={onResume}>
            {en ? "Continue" : "Reprendre"}
            <ArrowRight size={15} />
          </button>
        </div>
      )}

      {(drawError || selected) && (
        <div className="draw-note" role="status" data-combination-id={selected?.id}>
          {drawError
            ? en ? "Could not load topics. Try again." : "Chargement impossible. Réessayez."
            : selected && (
                <>
                  {selected.month} {selected.year} · {en ? "Set" : "Série"}{" "}
                  {selected.combination.combinationNumber}
                  <CombinationStatus progress={progress} en={en} />
                  <button className="text-button" onClick={() => setSelected(null)}>
                    {en ? "Clear" : "Annuler"}
                  </button>
                </>
              )}
        </div>
      )}

      <section className="calm-practice-grid" aria-label={en ? "Practice modes" : "Modes d’entraînement"}>
        {TASK_KEYS.map((key) => {
          const info = TASK_INFO[key];
          const examPacing = { task1: "~12m", task2: "~20m", task3: "~28m" }[key];
          const shortDesc = en
            ? {
                task1: "Everyday message with all requested details.",
                task2: "Article or blog post with personal reaction.",
                task3: "Compare 2 documents + argue your stance.",
              }[key]
            : {
                task1: "Message du quotidien avec tous les détails.",
                task2: "Article ou récit avec réaction personnelle.",
                task3: "Synthèse de 2 documents + avis argumenté.",
              }[key];

          return (
            <article className="calm-task-card" key={key}>
              <div className="calm-task-top">
                <span className="calm-task-label">
                  {en ? "Task" : "Tâche"} {info.number}
                </span>
                <span className="calm-task-meta">
                  <Clock3 size={12} aria-hidden="true" />
                  {info.min}–{info.max}w · {examPacing}
                </span>
              </div>
              <h3>{en ? info.en : info.fr}</h3>
              <p>{shortDesc}</p>
              {selected && (
                <p className="calm-task-preview" lang="fr">
                  {normalizeParagraphText(selected.combination.tasks[key].instruction)}
                </p>
              )}
              <div className="calm-task-actions">
                <button
                  className="button primary"
                  onClick={() => (selected ? onStart(selected, key) : onPractice(key))}
                >
                  {progress?.tasks.has(key)
                    ? en ? "Repeat" : "Refaire"
                    : en ? "Start" : "Écrire"}
                  <ArrowRight size={14} />
                </button>
                <button className="text-button" onClick={() => onLibrary(key)}>
                  {en ? "Topics" : "Sujets"}
                </button>
              </div>
            </article>
          );
        })}

        <article className="calm-task-card is-exam">
          <div className="calm-task-top">
            <span className="calm-task-label">
              {en ? "Full exam" : "Examen complet"}
            </span>
            <span className="calm-task-meta">
              <Clock3 size={12} aria-hidden="true" />
              60 min · 3 {en ? "tasks" : "tâches"}
            </span>
          </div>
          <h3>{en ? "Full mock exam" : "Examen blanc"}</h3>
          <p>
            {selected
              ? `${selected.month} ${selected.year} · ${en ? "Set" : "Série"} ${selected.combination.combinationNumber}`
              : en
                ? "Timed 60-minute simulation with no writing aids."
                : "Simulation chronométrée de 60 min sans aide."}
          </p>
          <div className="calm-task-actions">
            <button
              className="button primary"
              onClick={() => (selected ? onStart(selected, "exam") : onPractice("exam"))}
            >
              {progress?.mockCompleted
                ? en ? "Retake" : "Refaire"
                : en ? "Start exam" : "Commencer"}
              <ArrowRight size={14} />
            </button>
            <button className="text-button" onClick={() => onLibrary("exam")}>
              {en ? "Browse" : "Choisir"}
            </button>
          </div>
        </article>
      </section>

      <div className={`home-bento-row ${!hasDrill || !submissions.length ? "is-single" : ""}`}>
        <CorrectionDrill en={en} onReady={setHasDrill} />
        {!!submissions.length && (
          <section className="panel simple-recent">
            <div className="section-head">
              <h2>{en ? "Recent writing" : "Dernières rédactions"}</h2>
              <button
                className="text-button"
                onClick={() => {
                  location.hash = "/dashboard/journal";
                }}
              >
                {en ? "View all" : "Tout voir"} ({submissions.length})
                <ArrowRight size={15} />
              </button>
            </div>
            <SessionList sessions={submissions.slice(0, 5)} onOpen={onOpen} />
          </section>
        )}
      </div>
    </div>
  );
};
