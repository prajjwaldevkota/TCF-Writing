import { DailyCoach } from "../components/StudyCoach";
import { TaskArt } from "../components/TaskArt";
import React, { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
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
import { PracticeTracker } from "../components/PracticeTracker";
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
  onProgress,
  onStart,
  onOpen,
}) => {
  const { store } = useWorkspace();
  const { language } = useLanguage();
  const en = language === "en";
  const [selected, setSelected] = useState<QuestionEntry | null>(null);
  const progress = selected ? progressBySet.get(selected.id) : undefined;
  const [backupDue, setBackupDue] = useState(() => {
    try {
      const after = Number(store.getItem("backup_prompt_after"));
      return after ? Date.now() >= after : submissions.length >= 5;
    } catch { return false; }
  });
  const [hasDrill, setHasDrill] = useState(false);
  const [drawError, setDrawError] = useState(false);
  const draw = async () => {
    try {
      const pool = await loadQuestions();
      setSelected(drawPracticeCombination(pool, progressBySet, store));
      setDrawError(false);
    } catch { setDrawError(true); }
  };
  return (
    <div className="page-enter study-home">
      <div className="page-heading">
        <div>
          <span className="course-label">TCF Canada · Expression écrite</span>
          <h1>{name ? (en ? "Hello, " : "Bonjour, ") + name.split(" ")[0] : (en ? "Writing practice" : "À vos plumes")}</h1>
          <p>{en ? "How much time do you have today?" : "Combien de temps avez-vous aujourd’hui ?"}</p>
        </div>
      </div>
      {draft && (
        <div className="resume-banner">
          <span className="resume-icon">
            <RotateCcw size={20} />
          </span>
          <div>
            <strong>
              {en ? "Continue your saved draft" : "Reprendre votre brouillon"}
            </strong>
            <p>
              {draft.mode === "exam"
                ? en
                  ? "Full mock exam"
                  : "Examen blanc"
                : `${en ? "Task" : "Tâche"} ${TASK_INFO[draft.activeTask].number}`}{" "}
              · {draft.month} {draft.year}
            </p>
          </div>
          <button className="button primary" onClick={onResume}>
            {en ? "Continue" : "Reprendre"}
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      <DailyCoach submissions={submissions} en={en} drill={hasDrill} onPractice={onPractice} onProgress={onProgress} />
      <div className="study-options">
        <section className="study-tasks">
          <header>
            <h2>{en ? "Choose a session" : "Choisir une séance"}</h2>
            <button type="button" className="text-button random-combination-button" onClick={draw}>
              <Shuffle size={16} />{selected ? (en ? "Shuffle again" : "Autre série") : (en ? "Random set" : "Série au hasard")}
            </button>
          </header>
          {(drawError || selected) && <div className="draw-note" role="status" data-combination-id={selected?.id}>
            {drawError ? (en ? "Could not load topics. Try again." : "Chargement impossible. Réessayez.") : selected && <>
              {selected.month} {selected.year} · {en ? "Set" : "Série"} {selected.combination.combinationNumber}
              <CombinationStatus progress={progress} en={en} />
              <button className="text-button" onClick={() => setSelected(null)}>{en ? "Clear" : "Annuler"}</button>
            </>}
          </div>}
          {TASK_KEYS.map(key => {
            const info = TASK_INFO[key];
            const examPacing = { task1: "~12 min", task2: "~20 min", task3: "~28 min" }[key];
            const roleHint = en
              ? {
                  task1: "Everyday message · cover every requested detail",
                  task2: "Blog or article · story + personal reaction",
                  task3: "2 documents · synthesis (40–60w) + argument (80–120w)",
                }[key]
              : {
                  task1: "Message du quotidien · inclure chaque détail demandé",
                  task2: "Article ou billet · récit + impressions personnelles",
                  task3: "2 documents · synthèse (40–60 mots) + avis (80–120 mots)",
                }[key];
            return <div className={`study-task ${info.color}`} key={key}>
              <div className="task-cover">
                <div><strong>{en ? "Task" : "Tâche"} {info.number}</strong>
                <span><Clock3 size={15} />{examPacing} {en ? "in exam" : "à l’examen"}</span></div>
                <TaskArt task={key} />
              </div>
              <div>
                <h3>{en ? info.en : info.fr}</h3>
                <p><strong>{info.min}–{info.max} {en ? "words" : "mots"}</strong> · {roleHint}</p>
                {selected && <p lang="fr">{normalizeParagraphText(selected.combination.tasks[key].instruction)}</p>}
              </div>
              <div className="task-actions">
                <button className="study-start" onClick={() => selected ? onStart(selected, key) : onPractice(key)}>
                  {progress?.tasks.has(key) ? (en ? "Repeat" : "Refaire") : (en ? "Start" : "Écrire")}
                  <span className="sr-only">{en ? "Task" : "Tâche"} {info.number}</span><ArrowRight size={16}/>
                </button>
                <button className="text-button task-browse" onClick={() => onLibrary(key)}>
                  {en ? "Choose a topic" : "Choisir un sujet"} <ArrowUpRight size={14}/>
                  <span className="sr-only">{en ? "Task" : "Tâche"} {info.number}</span>
                </button>
              </div>
            </div>;
          })}
        </section>
        <section className="study-exam">
          <img src="/exam-paper.svg" width="220" height="128" alt="" />
          <h2>{en ? "Full mock exam" : "Examen blanc"}</h2>
          <p><Clock3 size={17}/>60 min · {en ? "3 tasks" : "3 tâches"}</p>
          <p>{selected ? (en ? "Use the selected set" : "Série sélectionnée") + " · " + selected.month + " " + selected.year + " / " + selected.combination.combinationNumber
            : en ? "One timer for all three tasks. No templates or writing hints." : "Un seul chrono pour les trois tâches, sans modèle ni aide à la rédaction."}</p>
          <button className="button" onClick={() => selected ? onStart(selected, "exam") : onPractice("exam")}>
            {progress?.mockCompleted ? (en ? "Retake exam" : "Refaire l’examen") : (en ? "Start exam" : "Commencer l’examen")} <ArrowRight size={17} />
          </button>
          <button className="browse-exams" onClick={() => onLibrary("exam")}>
            {en ? "Browse full exams" : "Choisir un examen"} <ArrowUpRight size={15}/>
          </button>
        </section>
      </div>
      {backupDue && !!submissions.length && <div className="row wrap notice">
        <span>{en ? "Keep a copy of your writing and study progress." : "Gardez une copie de vos rédactions et de votre progression."}</span>
        <a href="#/settings" className="text-button">{en ? "Backup settings" : "Réglages de sauvegarde"}</a>
        <button className="text-button" onClick={() => {
          setBackupDue(false);
          try { store.setItem("backup_prompt_after", String(Date.now() + 7 * 86400000)); } catch { /* Dismiss for this visit. */ }
        }}>{en ? "Remind me in a week" : "Me le rappeler dans une semaine"}</button>
      </div>}
      <CorrectionDrill en={en} onReady={setHasDrill} />
      <PracticeTracker submissions={submissions} onProgress={onProgress} />
      {!!submissions.length && (
        <section className="panel simple-recent">
          <div className="section-head">
            <h2>{en ? "Your recent writing" : "Vos dernières rédactions"}</h2>
            <button className="text-button" onClick={() => { location.hash = "/dashboard/journal"; }}>
              {en ? "View all writings" : "Voir toutes les rédactions"} ({submissions.length})
              <ArrowRight size={15} />
            </button>
          </div>
          <SessionList sessions={submissions.slice(0, 3)} onOpen={onOpen} />
        </section>
      )}
    </div>
  );
};
