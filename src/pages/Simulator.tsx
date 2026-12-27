import { useWorkspace } from "../context/WorkspaceContext";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Clock3,
  FileCheck2,
  Pause,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Maximize2,
  Minimize2,
} from "lucide-react";
import type { ExamResult, TaskKey } from "../types/exam";
import { PracticeSession, sessionElapsed, sessionTaskTimes, TASK_INFO, TASK_KEYS } from "../utils/practice";
import { countFrenchWords, formatTime } from "../utils/wordCount";
import { cleanDocumentText, normalizeParagraphText } from "../utils/cleanText";
import { sourceOverlap } from "../services/writingMechanics";
import { proofreadDraft } from "../utils/proofreadCheck";
import { studyCoach } from "../utils/studyCoach";
import { PHRASES, phraseList } from "../utils/workspaceStorage";
import { AccentBar } from "../components/AccentBar";
import { useLanguage } from "../context/LanguageContext";
const WritingTemplatePanel = React.lazy(() => import("../components/WritingTemplatePanel")
  .then(module => ({ default: module.WritingTemplatePanel })));

const CHECKS = {
  task1: [
    "Le destinataire et le but du message sont clairs.",
    "J’ai inclus tous les détails demandés.",
    "Mon introduction et ma fin conviennent au destinataire.",
    "J’ai relu les accords, les verbes et les accents.",
  ],
  task2: [
    "Mon récit suit une progression facile à suivre.",
    "J’ai donné des détails concrets.",
    "Mes commentaires répondent à l’objectif du texte.",
    "Le ton et la forme conviennent aux lecteurs.",
  ],
  task3: [
    "J’ai reformulé le point de vue de chaque document.",
    "J’ai établi un lien entre les deux points de vue.",
    "Ma position est claire, avec une raison ou un exemple.",
    "Ma conclusion correspond à mon argumentation.",
  ],
};
const CHECKS_EN = {
  task1: [
    "The reader and purpose are clear.",
    "I included all requested details.",
    "My opening and closing suit the recipient.",
    "I checked agreements, verbs and accents.",
  ],
  task2: [
    "My account has a clear progression.",
    "I included concrete details.",
    "My comments serve the purpose of the text.",
    "The tone and format suit the readership.",
  ],
  task3: [
    "I reformulated both documents’ viewpoints.",
    "I connected and compared the two views.",
    "My position has a reason or an example.",
    "My conclusion follows my argument.",
  ],
};
function useSessionElapsed(session: PracticeSession) {
  const isTicking = session.runningSince != null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!isTicking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isTicking, session.runningSince, session.elapsedSeconds]);

  return sessionElapsed(session, now);
}

const SessionTimerControls: React.FC<{
  session: PracticeSession;
  en: boolean;
  onToggleTimer: () => void;
  onExpire: () => void;
}> = React.memo(({ session, en, onToggleTimer, onExpire }) => {
  const isExam = session.mode === "exam";
  const elapsed = useSessionElapsed(session);
  const running = session.runningSince != null;
  const timerAction = running
    ? (en ? "Pause timer" : "Mettre le chrono en pause")
    : isExam || elapsed > 0
      ? (en ? "Resume timer" : "Reprendre le chrono")
      : (en ? "Start timer" : "Démarrer le chrono");
  const timeLeft = Math.max(0, 3600 - elapsed);

  useEffect(() => {
    if (isExam && timeLeft === 0) onExpire();
  }, [isExam, timeLeft, onExpire]);

  if (!isExam) {
    const minutes = TASK_INFO[session.activeTask].minutes;
    return (
      <div className="writing-clock practice-clock">
        <span role="timer" aria-label={en ? "Elapsed time" : "Temps écoulé"}>
          {formatTime(elapsed)}
        </span>
        <small>{en ? "Suggested" : "Temps conseillé"} · {minutes} min</small>
        <button type="button" className="button primary" onClick={onToggleTimer}>
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? "Pause" : elapsed > 0 ? (en ? "Resume" : "Reprendre") : timerAction}
        </button>
      </div>
    );
  }

  return (
    <div className={`writing-clock ${timeLeft < 300 ? "urgent" : ""}`}>
      <Clock3 size={22} aria-hidden="true" />
      <span role="timer" aria-label={en ? "Time left" : "Temps restant"}>{formatTime(timeLeft)}</span>
      <small>{en ? "Time left" : "Temps restant"}</small>
      <button
        type="button"
        className="icon-button"
        onClick={onToggleTimer}
        aria-label={timerAction}
        title={timerAction}
      >
        {running ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </div>
  );
});

const ExamStatusBanner: React.FC<{
  session: PracticeSession;
  en: boolean;
}> = React.memo(({ session, en }) => {
  const timeLeft = Math.max(0, 3600 - useSessionElapsed(session));

  if (session.runningSince == null) {
    return (
      <div role="status" className="exam-simulation-banner normal">
        {en ? "Exam timer paused" : "Chronomètre de l’examen en pause"}
      </div>
    );
  }

  return (
    <div
      role="status"
      className={`exam-simulation-banner ${
        timeLeft <= 300 ? "critical" : timeLeft <= 900 ? "warning" : "normal"
      }`}
    >
      <div className="exam-banner-left">
        <span className="exam-badge">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>
            {en ? "TCF Canada mock conditions" : "Conditions d’examen TCF Canada"}
          </span>
        </span>
        <span className="exam-conditions-tag">
          {en
            ? "60 min shared · Spell-check & paste disabled"
            : "60 min globales · Correcteur et collage désactivés"}
        </span>
      </div>
      <div className="exam-banner-right">
        {timeLeft <= 300 ? (
          <span className="exam-urgency-alert pulse">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>
              {en
                ? "Final 5 minutes — check agreements and accents."
                : "Dernières 5 minutes — relisez les accords et accents."}
            </span>
          </span>
        ) : timeLeft <= 900 ? (
          <span className="exam-urgency-alert">
            <Clock3 size={14} aria-hidden="true" />
            <span>
              {en
                ? "15 minutes left — reserve time for Task 3."
                : "15 minutes restantes — gardez du temps pour la tâche 3."}
            </span>
          </span>
        ) : (
          <span className="exam-hint">
            {en
              ? "Divide your 60 minutes freely across all three tasks."
              : "Répartissez librement vos 60 minutes entre les trois tâches."}
          </span>
        )}
      </div>
    </div>
  );
});

export function Simulator({
  initialSession,
  submissions = [],
  onFinishExam,
  onCancelExam,
  onDraftChange,
}: {
  initialSession: PracticeSession;
  submissions?: ExamResult[];
  onFinishExam: (result: ExamResult) => boolean;
  onCancelExam: () => void;
  onDraftChange: (session: PracticeSession) => void;
}) {
  const { savePracticeSession, store } = useWorkspace();
  const { language } = useLanguage();
  const en = language === "en";
  const normalizedInitial = useMemo<PracticeSession>(() => (
    initialSession.mode === "exam" && initialSession.runningSince != null && initialSession.taskRunningSince === undefined
      ? { ...initialSession, taskRunningSince: initialSession.runningSince }
      : initialSession
  ), [initialSession]);
  const [session, setSession] = useState(normalizedInitial);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "failed">("saved");
  const [focusWriting, setFocusWriting] = useState(false);
  const [mobilePromptOpen, setMobilePromptOpen] = useState(initialSession.mode !== "exam");
  const [accentsOpen, setAccentsOpen] = useState(() => {
    try {
      const saved = store.getItem("tcf_accents_open");
      if (saved === "true") return true;
      if (saved === "false") return false;
    } catch { /* Ignore blocked storage. */ }
    return typeof window !== "undefined" && window.innerWidth >= 768;
  });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [templates, setTemplates] = useState(false);
  const [finish, setFinish] = useState(false);
  const [saveFailure, setSaveFailure] = useState(false);
  const modalRef = useRef<HTMLElement>(null);
  const finishButtonRef = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);
  const [sourcesCollapsed, setSourcesCollapsed] = useState(false);
  const referenceRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const sessionRef = useRef(normalizedInitial);
  const dirtyRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;

  const flushDraft = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!dirtyRef.current || finished.current) return true;
    const ok = savePracticeSession(sessionRef.current);
    setSaveStatus(ok ? "saved" : "failed");
    dirtyRef.current = !ok;
    onDraftChangeRef.current(sessionRef.current);
    return ok;
  }, [savePracticeSession]);

  const task = session.activeTask;
  const showReference = (section: string) => {
    setSourcesCollapsed(false);
    requestAnimationFrame(() => {
      const panel = referenceRef.current;
      const target = panel?.querySelector<HTMLElement>(section);
      if (!panel || !target) return;
      panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 10;
    });
  };
  const info = TASK_INFO[task];
  const requirement = session.combination.tasks[task];
  const isExam = session.mode === "exam";

  const count1 = useMemo(() => countFrenchWords(session.answers.task1), [session.answers.task1]);
  const count2 = useMemo(() => countFrenchWords(session.answers.task2), [session.answers.task2]);
  const count3 = useMemo(() => countFrenchWords(session.answers.task3), [session.answers.task3]);
  const wordCounts = useMemo(
    () => ({ task1: count1, task2: count2, task3: count3 }),
    [count1, count2, count3],
  );
  const words = wordCounts[task];
  const inRange =
    words >= requirement.minWords && words <= requirement.maxWords;
  const withinRangeCount = session.keys.filter((key) => {
    const count = wordCounts[key];
    const target = session.combination.tasks[key];
    return count >= target.minWords && count <= target.maxWords;
  }).length;

  const cleanedPrompt = useMemo(
    () => normalizeParagraphText(requirement.instruction || requirement.title),
    [requirement.instruction, requirement.title],
  );
  const cleanedDoc1 = useMemo(
    () => (requirement.document1 ? cleanDocumentText(requirement.document1) : ""),
    [requirement.document1],
  );
  const cleanedDoc2 = useMemo(
    () => (requirement.document2 ? cleanDocumentText(requirement.document2) : ""),
    [requirement.document2],
  );
  const watchlist = useMemo(
    () => (isExam ? [] : studyCoach(submissions).recurring),
    [isExam, submissions],
  );
  const savedPhrases = useMemo(() => {
    if (isExam) return [];
    try {
      return phraseList(JSON.parse(store.getItem(PHRASES) || "[]")).slice(0, 12);
    } catch {
      return [];
    }
  }, [isExam, store]);
  const liveOverlap = useMemo(() => {
    if (isExam || task !== "task3" || words < 20 || !cleanedDoc1 || !cleanedDoc2) return null;
    const overlap = sourceOverlap(session.answers.task3, [cleanedDoc1, cleanedDoc2]);
    return overlap.covered_tokens >= 8 && overlap.percent >= 22 ? overlap : null;
  }, [isExam, task, words, session.answers.task3, cleanedDoc1, cleanedDoc2]);
  const task3Parts = useMemo(() => {
    if (task !== "task3") return null;
    const blocks = session.answers.task3
      .split(/\n\s*\n/)
      .map(b => b.trim())
      .filter(Boolean);
    if (blocks.length < 2) return { separated: false, synthesis: words, opinion: 0 };
    const synthesis = countFrenchWords(blocks[0]);
    const opinion = blocks.slice(1).reduce((sum, b) => sum + countFrenchWords(b), 0);
    return { separated: true, synthesis, opinion };
  }, [task, session.answers.task3, words]);
  const proofreadIssues = useMemo(() => {
    if (!finish) return [];
    return session.keys.flatMap((k) =>
      proofreadDraft(k, session.answers[k], en).map((msg) => ({ key: k, msg })),
    );
  }, [finish, session.keys, session.answers, en]);
  const updateOutline = (field: "doc1" | "doc2" | "contrast" | "stance", value: string) => {
    const prev = sessionRef.current.task3Outline ?? { doc1: "", doc2: "", contrast: "", stance: "" };
    update({ task3Outline: { ...prev, [field]: value } }, false);
  };

  const responseHint = en
    ? {
        task1:
          "Write the message requested in the prompt. Adapt your greeting, details and closing to the reader.",
        task2:
          "Write the text requested in the prompt. Describe the experience in a clear order and include your impressions.",
        task3:
          "Compare the two documents in your own words, then explain and support your opinion. Write one connected response.",
      }[task]
    : {
        task1:
          "Rédigez le message demandé. Adaptez votre formule d’appel, vos détails et votre conclusion au destinataire.",
        task2:
          "Rédigez le texte demandé. Racontez l’expérience dans un ordre clair et donnez vos impressions.",
        task3:
          "Comparez les deux documents avec vos propres mots, puis expliquez et justifiez votre opinion. Rédigez un seul texte structuré.",
      }[task];

  const update = useCallback(
    (patch: Partial<PracticeSession>, immediate = true) => {
      const next: PracticeSession = {
        ...sessionRef.current,
        ...patch,
        savedAt: new Date().toISOString(),
      };
      sessionRef.current = next;
      setSession(next);

      dirtyRef.current = true;
      if (immediate) {
        flushDraft();
      } else {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        setSaveStatus("saving");
        debounceTimerRef.current = window.setTimeout(flushDraft, 250);
      }
    },
    [flushDraft],
  );

  const complete = useCallback(() => {
    if (finished.current) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const current = sessionRef.current;
    const currentIsExam = current.mode === "exam";
    const now = Date.now();
    const totalElapsed = sessionElapsed(current, now);
    const taskTimes = currentIsExam ? sessionTaskTimes(current, now) : undefined;
    const counts = Object.fromEntries(
      TASK_KEYS.map((k) => [k, countFrenchWords(current.answers[k])]),
    ) as ExamResult["wordCounts"];
    const result: ExamResult = {
      id: current.sessionId,
      createdAt: new Date().toISOString(),
      combination: current.combination,
      year: current.year,
      month: current.month,
      answers: current.answers,
      wordCounts: counts,
      timeUsedSeconds: currentIsExam ? Math.min(totalElapsed, 3600) : totalElapsed,
      ...(taskTimes ? { taskTimeSeconds: taskTimes } : {}),
      isPracticeMode: !currentIsExam,
      practiceTask: current.keys.join(","),
      practiceTasks: current.keys,
      allocatedMinutes: currentIsExam ? 60 : undefined,
      revisionOf: current.revisionOf,
    };
    if (onFinishExam(result)) finished.current = true;
    else {
      flushDraft();
      setSaveFailure(true);
      setFinish(true);
    }
  }, [onFinishExam, flushDraft]);

  useEffect(() => {
    if (!finish) return;
    const before = finishButtonRef.current;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFinish(false);
        return;
      }
      if (event.key === "Tab") {
        const controls = modalRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input,textarea,select,[tabindex="0"]',
        );
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      before?.focus();
    };
  }, [finish]);

  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (finished.current) return;
      if (!savePracticeSession(sessionRef.current)) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const onHide = () => {
      if (!finished.current) void flushDraft();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && !finished.current) {
        void flushDraft();
      }
    };
    window.addEventListener("beforeunload", before);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", before);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      if (!finished.current && dirtyRef.current) {
        savePracticeSession(sessionRef.current);
      }
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [flushDraft]);

  const toggleTimer = useCallback(() => {
    const current = sessionRef.current;
    const now = Date.now();
    const pausing = current.runningSince != null;
    update(
      pausing
        ? {
            elapsedSeconds: sessionElapsed(current, now),
            runningSince: null,
            ...(current.mode === "exam"
              ? { taskElapsedSeconds: sessionTaskTimes(current, now), taskRunningSince: null }
              : {}),
          }
        : {
            runningSince: now,
            ...(current.mode === "exam" ? { taskRunningSince: now } : {}),
          },
      true,
    );
  }, [update]);
  const switchTask = useCallback((nextTask: TaskKey) => {
    const current = sessionRef.current;
    if (current.activeTask === nextTask) return;
    const now = Date.now();
    update(
      {
        activeTask: nextTask,
        ...(current.mode === "exam"
          ? {
              taskElapsedSeconds: sessionTaskTimes(current, now),
              taskRunningSince: current.runningSince != null ? now : null,
            }
          : {}),
      },
      true,
    );
  }, [update]);
  const toggleAccents = () => {
    const next = !accentsOpen;
    setAccentsOpen(next);
    try {
      store.setItem("tcf_accents_open", String(next));
    } catch { /* Ignore blocked storage. */ }
  };

  const handleCancel = () => {
    if (flushDraft()) onCancelExam();
  };

  const downloadDraft = () => {
    const current = sessionRef.current;
    const text = current.keys.map((key) =>
      [`Tâche ${TASK_INFO[key].number}`, current.combination.tasks[key].title, "", current.answers[key]].join("\n")
    ).join("\n\n");
    const href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `tcf-brouillon-${current.sessionId}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const downloadButton = (
    <button className="button secondary" onClick={downloadDraft}>
      {en ? "Download draft" : "Télécharger le brouillon"}
    </button>
  );

  const insert = (character: string) => {
    const editor = textRef.current;
    if (!editor) return;
    const a = editor.selectionStart;
    const b = editor.selectionEnd;
    update(
      {
        answers: {
          ...sessionRef.current.answers,
          [task]:
            sessionRef.current.answers[task].slice(0, a) +
            character +
            sessionRef.current.answers[task].slice(b),
        },
      },
      false,
    );
    requestAnimationFrame(() => {
      editor.focus();
      editor.setSelectionRange(a + character.length, a + character.length);
    });
  };
  return (
    <div
      className={`writing-workspace focused-workspace ${task === "task3" ? "comparison-workspace" : ""} ${isExam ? "exam-workspace" : ""} ${focusWriting ? "writing-only" : ""}`}
    >
      <header className="writing-session-header">
        <div className="writing-session-title">
          <button
            className="writing-back icon-button"
            onClick={handleCancel}
            aria-label={
              en
                ? "Save and leave writing"
                : "Enregistrer et quitter la rédaction"
            }
            title={en ? "Save and leave" : "Enregistrer et quitter"}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1>
              {focusWriting
                ? session.revisionOf
                  ? en
                    ? "Revision"
                    : "Réécriture"
                  : en
                    ? "Your writing"
                    : "Votre rédaction"
                : en
                  ? info.en
                  : info.fr}
            </h1>
            <p>
              {isExam
                ? en
                  ? "Full mock exam"
                  : "Examen blanc"
                : session.revisionOf
                  ? en
                    ? "Revision"
                    : "Réécriture"
                  : en
                    ? "Guided practice"
                    : "Pratique guidée"}{" "}
              · {session.month} {session.year}
              {" · "}
              {en ? "Set" : "Combinaison"}{" "}
              {session.combination.combinationNumber}
            </p>
          </div>
        </div>
        <SessionTimerControls
          session={session}
          en={en}
          onToggleTimer={toggleTimer}
          onExpire={complete}
        />
      </header>
      {isExam && <ExamStatusBanner session={session} en={en} />}
      <div className="writing-session-bar">
        {session.keys.length > 1 ? (
          <div
            className="writing-task-switch"
            aria-label={en ? "Writing tasks" : "Tâches de rédaction"}
          >
            {session.keys.map((key) => {
              const n = wordCounts[key];
              const r = session.combination.tasks[key];
              return (
                <button
                  key={key}
                  aria-pressed={task === key}
                  onClick={() => switchTask(key)}
                >
                  {en ? "Task" : "Tâche"} {TASK_INFO[key].number}
                  <small>
                    {n} {en ? "words" : "mots"}
                  </small>
                  {n >= r.minWords && n <= r.maxWords ? (
                    <Check
                      size={14}
                      aria-label={
                        en ? "Word target reached" : "Nombre de mots respecté"
                      }
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="writing-task-label">
            {en ? "Task" : "Tâche"} {info.number}
            <span>
              {" "}
              {requirement.minWords}–{requirement.maxWords}{" "}
              {en ? "words" : "mots"}
            </span>
          </span>
        )}
        <span
          className={`writing-save-status ${saveStatus === "failed" ? "error-text" : ""}`}
          role="status"
        >
          {saveStatus === "saved" ? <Check size={14} /> : <Save size={14} />}{" "}
          {saveStatus === "saving" ? (en ? "Saving…" : "Sauvegarde en cours…") : saveStatus === "saved"
            ? en
              ? "Saved"
              : "Sauvegardé"
            : en
              ? "Draft save failed"
              : "Échec de la sauvegarde"}
        </span>
      </div>
      {saveStatus === "failed" && <div className="notice warning">{downloadButton}</div>}
      {isExam && (
        <div className="session-progress">
          <span>
            {en ? "Word targets" : "Objectifs de longueur"}:{" "}
            <strong>
              {withinRangeCount}/{session.keys.length}
            </strong>
          </span>
          <progress
            max={session.keys.length}
            value={withinRangeCount}
            aria-label={
              en
                ? "Tasks within the word range"
                : "Tâches respectant la plage de mots"
            }
          />
          <small>
            {en
              ? "Remember to review your content too."
              : "Pensez aussi à relire le contenu."}
          </small>
        </div>
      )}
      <div className="writing-layout">
        {!focusWriting && (
          <aside
            className={`writing-reference ${task === "task3" || mobilePromptOpen ? "" : "prompt-collapsed"}`}
            aria-label={
              en ? "Prompt and source documents" : "Consigne et documents"
            }
          >
            <div className="writing-reference-header">
              <h2>
                {task === "task3"
                  ? en
                    ? "Prompt & documents"
                    : "Consigne et documents"
                  : en
                    ? "Your prompt"
                    : "La consigne"}
              </h2>
              {!isExam && (
                <button
                  className="text-button"
                  onClick={() => setTemplates(true)}
                >
                  <BookOpen size={15} />
                  {en ? "Templates" : "Modèles"}
                </button>
              )}
            </div>
            {task === "task3" ? (
              <div className="source-shortcuts" role="group" aria-label={en ? "Jump to" : "Accès rapide"}>
                <button onClick={() => showReference(".writing-prompt")}>{en ? "Prompt" : "Consigne"}</button>
                {[1, 2].map(number => (
                  <button key={number} onClick={() => showReference("#source-" + number)}>
                    Document {number}
                  </button>
                ))}
                <button className="source-toggle" aria-expanded={!sourcesCollapsed}
                  aria-controls="task-prompt-content"
                  aria-label={sourcesCollapsed ? (en ? "Show documents" : "Afficher les documents") : (en ? "Hide documents" : "Masquer les documents")}
                  onClick={() => setSourcesCollapsed(!sourcesCollapsed)}>
                  <ChevronDown size={16} />
                </button>
                {!isExam && <button className="compact-templates" onClick={() => setTemplates(true)}
                  aria-label={en ? "Templates" : "Modèles"}><BookOpen size={16} /></button>}
              </div>
            ) : (
              <div className="mobile-prompt-tools">
                <button
                  aria-expanded={mobilePromptOpen}
                  aria-controls="task-prompt-content"
                  onClick={() => setMobilePromptOpen(!mobilePromptOpen)}
                >
                  {mobilePromptOpen
                    ? en
                      ? "Collapse prompt"
                      : "Réduire la consigne"
                    : en
                      ? "Read the prompt"
                      : "Lire la consigne"}
                  <ChevronDown size={15} />
                </button>
                <button
                  onClick={() => {
                    if (isExam) setMobilePromptOpen(false);
                    textRef.current?.focus({ preventScroll: true });
                    textRef.current?.scrollIntoView({ block: "center" });
                  }}
                >
                  {en ? "Write" : "Écrire"}
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
            <div key={task} ref={referenceRef} className={`writing-reference-scroll ${task === "task3" && sourcesCollapsed ? "sources-hidden" : ""}`} id="task-prompt-content" tabIndex={0}>
              <section className="writing-prompt">
                <h3 className={isExam || task === "task3" ? undefined : "sr-only"}>
                  {task === "task3"
                    ? en
                      ? "Topic"
                      : "Le sujet"
                    : en
                      ? "Read the prompt"
                      : "Lisez la consigne"}
                </h3>
                <p lang="fr">
                  {cleanedPrompt}
                </p>
              </section>
              {!isExam && (
                <div className="task-brief study-brief">
                  <p>{responseHint}</p>
                </div>
              )}
              {task === "task3" && (
                <div className="writing-source-documents">
                  <p className="source-intro">
                    {en
                      ? "Compare the two views in your own words, then defend your position. Sample format · 40–60 words for the comparison and 80–120 for your opinion."
                      : "Comparez les deux points de vue avec vos propres mots, puis défendez votre position. Format type · 40 à 60 mots pour la comparaison et 80 à 120 pour votre avis."}
                  </p>
                  {[cleanedDoc1, cleanedDoc2].map(
                    (doc, i) => (
                      <section key={i} id={`source-${i + 1}`}>
                        <h3>
                          <span>{i + 1}</span>Document {i + 1}
                        </h3>
                        <p lang="fr">
                          {doc ||
                            (en
                              ? "This source document is missing. Source comparison cannot be graded."
                              : "Document manquant : la comparaison des sources ne peut pas être évaluée.")}
                        </p>
                      </section>
                    ),
                  )}
                </div>
              )}
              {!isExam && (
                <details className="writing-help">
                  <summary>
                    {en ? "Need a little guidance?" : "Besoin d’un repère ?"}
                    <ChevronDown size={15} />
                  </summary>
                  <p>
                    {en
                      ? task === "task3"
                        ? "Reformulate both viewpoints, compare them, then defend your position with a reason or example."
                        : task === "task2"
                          ? "Set the scene, recount the experience, then explain what you think about it."
                          : "Identify the reader, include every requested detail, and finish with a suitable closing."
                      : task === "task3"
                        ? "Reformulez les deux points de vue, comparez-les, puis défendez votre position avec une raison ou un exemple."
                        : task === "task2"
                          ? "Plantez le décor, racontez l’expérience, puis expliquez ce que vous en pensez."
                          : "Identifiez le destinataire, incluez chaque détail demandé et terminez avec une formule adaptée."}
                  </p>
                  <div className="writing-checklist">
                    {(en ? CHECKS_EN : CHECKS)[task].map((text, i) => (
                      <label key={`${task}-${i}`}>
                        <input
                          type="checkbox"
                          checked={!!checked[`${task}-${i}`]}
                          onChange={(e) =>
                            setChecked({
                              ...checked,
                              [`${task}-${i}`]: e.target.checked,
                            })
                          }
                        />
                        <span>{text}</span>
                      </label>
                    ))}
                  </div>
                </details>
              )}
              {!isExam && (watchlist.length > 0 || savedPhrases.length > 0) && (
                <details className="writing-help watchlist-drawer">
                  <summary>
                    {en
                      ? "Errors to watch & saved phrases"
                      : "Points de vigilance et expressions"}
                    <ChevronDown size={15} />
                  </summary>
                  {watchlist.length > 0 && (
                    <div className="watchlist-section">
                      <strong>
                        {en
                          ? "Double-check your recurring patterns"
                          : "Vérifiez vos erreurs récurrentes"}
                      </strong>
                      <ul className="watchlist-items">
                        {watchlist.map((pattern) => (
                          <li key={pattern.name}>
                            <span>{pattern.name}</span>
                            <small lang="fr">
                              <del>{pattern.original}</del> → <b>{pattern.correction}</b>
                            </small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {savedPhrases.length > 0 && (
                    <div className="watchlist-section">
                      <strong>
                        {en
                          ? "Saved phrases (click to insert)"
                          : "Expressions enregistrées (cliquer pour insérer)"}
                      </strong>
                      <div className="saved-phrase-chips">
                        {savedPhrases.map((phrase) => (
                          <button
                            key={phrase.id}
                            type="button"
                            className="phrase-chip"
                            lang="fr"
                            onClick={() => insert(phrase.text)}
                            title={phrase.cue ? `${phrase.cue} — ${en ? "click to insert" : "cliquer pour insérer"}` : en ? "Insert at cursor" : "Insérer au curseur"}
                          >
                            <Plus size={13} aria-hidden="true" />
                            <span>{phrase.text}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </details>
              )}
              {!isExam && session.revisionOf && (
                <details className="writing-help revision-reference">
                  <summary>
                    {en
                      ? "Previous version & priorities"
                      : "Version précédente et priorités"}
                    <ChevronDown size={15} />
                  </summary>
                  {!!session.priorities?.length && (
                    <ul>
                      {session.priorities.map((priority, i) => (
                        <li key={i}>{priority}</li>
                      ))}
                    </ul>
                  )}
                  <p>{session.previousAnswer}</p>
                </details>
              )}
            </div>
          </aside>
        )}
        <section
          className="writing-desk"
          aria-label={en ? "Your writing" : "Votre rédaction"}
        >
          <div className="writing-editor-header">
            <h2>
              <label htmlFor="task-response">
                {en ? "Your response" : "Votre réponse"}
              </label>
            </h2>
            <div className="row">
              <button
                className="writing-tool-button writing-accent-toggle"
                aria-expanded={accentsOpen}
                aria-controls="writing-accents"
                onClick={toggleAccents}
              >
                <b aria-hidden="true">é</b>
                <span>Accents</span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              <button
                className="writing-tool-button"
                aria-pressed={focusWriting}
                onClick={() => setFocusWriting(!focusWriting)}
                title={
                  focusWriting
                    ? en
                      ? "Show the prompt and documents"
                      : "Afficher la consigne et les documents"
                    : en
                      ? "Give all the space to writing"
                      : "Donner toute la place à la rédaction"
                }
              >
                {focusWriting ? (
                  <Minimize2 size={16} />
                ) : (
                  <Maximize2 size={16} />
                )}
                <span>
                  {focusWriting
                    ? task === "task3"
                      ? en
                        ? "Documents"
                        : "Documents"
                      : en
                        ? "Prompt"
                        : "Consigne"
                    : en
                      ? "Expand"
                      : "Agrandir"}
                </span>
              </button>
            </div>
          </div>
          <p className="response-instructions" id="response-instructions">
            {requirement.minWords}–{requirement.maxWords} {en ? "words in French" : "mots en français"}
          </p>
          {!isExam && task === "task3" && (
            <details className="writing-help scratchpad-drawer">
              <summary>
                {en
                  ? "3-minute plan (scratchpad — not graded)"
                  : "Plan en 3 minutes (brouillon — non évalué)"}
                <ChevronDown size={15} />
              </summary>
              <div className="scratchpad-grid">
                <label>
                  <span>{en ? "Doc 1 claim (your words)" : "Idée du doc 1 (vos mots)"}</span>
                  <input
                    type="text"
                    lang="fr"
                    value={session.task3Outline?.doc1 || ""}
                    onChange={(e) => updateOutline("doc1", e.target.value)}
                    placeholder={en ? "Main point of document 1…" : "Idée principale du document 1…"}
                  />
                </label>
                <label>
                  <span>{en ? "Doc 2 claim (your words)" : "Idée du doc 2 (vos mots)"}</span>
                  <input
                    type="text"
                    lang="fr"
                    value={session.task3Outline?.doc2 || ""}
                    onChange={(e) => updateOutline("doc2", e.target.value)}
                    placeholder={en ? "Main point of document 2…" : "Idée principale du document 2…"}
                  />
                </label>
                <label>
                  <span>{en ? "Shared tension / contrast" : "Lien ou opposition entre les deux"}</span>
                  <input
                    type="text"
                    lang="fr"
                    value={session.task3Outline?.contrast || ""}
                    onChange={(e) => updateOutline("contrast", e.target.value)}
                    placeholder={en ? "How they agree or conflict…" : "En quoi ils convergent ou s’opposent…"}
                  />
                </label>
                <label>
                  <span>{en ? "Your stance + 2 reasons" : "Votre position + 2 arguments"}</span>
                  <input
                    type="text"
                    lang="fr"
                    value={session.task3Outline?.stance || ""}
                    onChange={(e) => updateOutline("stance", e.target.value)}
                    placeholder={en ? "Position + concrete example…" : "Position + exemple concret…"}
                  />
                </label>
              </div>
            </details>
          )}
          {accentsOpen && (
            <AccentBar id="writing-accents" en={en} onInsert={insert} />
          )}
          <textarea
            id="task-response"
            aria-describedby="response-instructions word-target-status"
            ref={textRef}
            aria-label={
              en
                ? `Task ${info.number} response`
                : `Votre réponse à la tâche ${info.number}`
            }
            value={session.answers[task]}
            onChange={(e) =>
              update(
                {
                  answers: { ...session.answers, [task]: e.target.value },
                },
                false,
              )
            }
            onPaste={isExam ? (e) => e.preventDefault() : undefined}
            spellCheck={!isExam}
            lang="fr"
            placeholder={
              en
                ? [
                    "Start your message here…",
                    "Tell your experience here…",
                    "Compare the viewpoints, then develop your opinion here…",
                  ][info.number - 1]
                : [
                    "Commencez votre message ici…",
                    "Racontez votre expérience ici…",
                    "Comparez les points de vue, puis développez votre opinion ici…",
                  ][info.number - 1]
            }
          />
          {task3Parts && (task3Parts.separated || (!isExam && words >= 55)) && (
            <div className="task3-split-meter" role="status">
              {task3Parts.separated ? (
                <>
                  <span className={`split-pill ${task3Parts.synthesis >= 40 && task3Parts.synthesis <= 65 ? "is-good" : ""}`}>
                    <strong>{en ? "Part 1 · Synthesis" : "Partie 1 · Synthèse"}:</strong> {task3Parts.synthesis} {en ? "w" : "mots"} <small>(~40–60)</small>
                  </span>
                  <span className={`split-pill ${task3Parts.opinion >= 75 && task3Parts.opinion <= 125 ? "is-good" : ""}`}>
                    <strong>{en ? "Part 2 · Opinion" : "Partie 2 · Avis"}:</strong> {task3Parts.opinion} {en ? "w" : "mots"} <small>(~80–120)</small>
                  </span>
                </>
              ) : (
                <span className="split-hint">
                  {en
                    ? "Structure tip: leave a blank line between Part 1 (document synthesis, ~40–60 words) and Part 2 (your opinion, ~80–120 words)."
                    : "Astuce structure : sautez une ligne entre la 1re partie (synthèse des documents, ~40–60 mots) et la 2e partie (votre avis, ~80–120 mots)."}
                </span>
              )}
            </div>
          )}
          {liveOverlap && (
            <div className="paraphrase-alert" role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <div>
                <strong>
                  {en
                    ? `${liveOverlap.percent}% verbatim overlap with source documents`
                    : `${liveOverlap.percent} % de reprise mot à mot des documents`}
                </strong>
                <p>
                  {en
                    ? "Rephrase copied 4+ word chunks in your own words so TCF examiners credit your synthesis"
                    : "Reformulez les passages repris de 4 mots ou plus avec vos propres mots pour que votre synthèse soit valorisée"}
                  {liveOverlap.matched_phrases.length > 0 &&
                    ` (${liveOverlap.matched_phrases
                      .slice(0, 2)
                      .map((p) => `« ${p} »`)
                      .join(", ")})`}
                  .
                </p>
              </div>
            </div>
          )}
          <div
            className={`word-target ${words > requirement.maxWords ? "is-over" : inRange ? "is-valid" : ""}`}
            id="word-target-status"
          >
            {(() => {
              const scaleMax = Math.max(requirement.maxWords + 20, Math.round(requirement.maxWords * 1.15));
              const minPct = (requirement.minWords / scaleMax) * 100;
              const maxPct = (requirement.maxWords / scaleMax) * 100;
              const fillPct = Math.min(100, (words / scaleMax) * 100);
              return (
                <div
                  className="word-range-meter"
                  role="progressbar"
                  aria-label={en ? "Response word count" : "Nombre de mots de la réponse"}
                  aria-valuenow={words}
                  aria-valuemin={0}
                  aria-valuemax={requirement.maxWords}
                >
                  <div className="word-range-track">
                    <span
                      className="word-range-sweet"
                      style={{ left: `${minPct}%`, width: `${maxPct - minPct}%` }}
                      title={`${requirement.minWords}–${requirement.maxWords}`}
                    />
                    <span className="word-range-fill" style={{ width: `${fillPct}%` }} />
                    <span className="word-range-marker" style={{ left: `${fillPct}%` }} />
                  </div>
                  <div className="word-range-ticks" aria-hidden="true">
                    <span style={{ left: `${minPct}%` }}>{requirement.minWords}</span>
                    <span style={{ left: `${maxPct}%` }}>{requirement.maxWords}</span>
                  </div>
                </div>
              );
            })()}
            <span>
              {words > requirement.maxWords
                ? en
                  ? `Remove at least ${words - requirement.maxWords} ${words - requirement.maxWords === 1 ? "word" : "words"} to stay within the limit.`
                  : `Retirez au moins ${words - requirement.maxWords} ${words - requirement.maxWords === 1 ? "mot" : "mots"} pour respecter la limite.`
                : inRange
                  ? en
                    ? `Word target reached (${requirement.minWords}–${requirement.maxWords} words).`
                    : `Objectif de longueur atteint (${requirement.minWords}–${requirement.maxWords} mots).`
                  : en
                    ? `${requirement.minWords - words} more to reach the minimum of ${requirement.minWords} words.`
                    : `Encore ${requirement.minWords - words} mots pour atteindre le minimum de ${requirement.minWords} mots.`}
            </span>
          </div>
          <div className="writing-editor-footer">
            <div
              className={`writing-word-count ${inRange ? "valid" : words > requirement.maxWords ? "over" : ""}`}
            >
              <strong>{words}</strong>
              <span>{en ? "words" : "mots"}</span>
              <small>
                {inRange ? (
                  <>
                    <Check size={12} />
                    {en ? "Within range" : "Dans la plage"}
                  </>
                ) : (
                  `${requirement.minWords}–${requirement.maxWords} ${en ? "expected" : "attendus"}`
                )}
              </small>
            </div>
            <button
              ref={finishButtonRef}
              className="button primary"
              onClick={() => setFinish(true)}
            >
              {isExam
                ? en
                  ? "Finish mock"
                  : "Terminer l’examen"
                : en
                  ? "Finish writing"
                  : "Terminer la rédaction"}
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      </div>
      {templates && !isExam && (
        <React.Suspense fallback={<p role="status">{en ? "Loading templates…" : "Chargement des modèles…"}</p>}>
          <WritingTemplatePanel
            activeTask={task}
            isPracticeMode
            onClose={() => setTemplates(false)}
          />
        </React.Suspense>
      )}
      {finish && (
        <div className="modal-overlay" onClick={() => setFinish(false)}>
          <section
            ref={modalRef}
            className="lab-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finish-title"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="modal-icon">
              <FileCheck2 size={25} />
            </span>
            <h2 id="finish-title">
              {en
                ? "Save your writing?"
                : "Enregistrer votre rédaction ?"}
            </h2>
            <p>
              {en
                ? "Your writing will be saved. You can request feedback, then start a new revision."
                : "Votre rédaction sera enregistrée. Vous pourrez demander une correction, puis commencer une réécriture."}
            </p>
            {saveFailure && (
              <p className="notice warning" role="alert">
                {en
                  ? "The browser could not save your writing. Keep the editor open and copy your response before freeing storage."
                  : "Le navigateur n’a pas pu enregistrer votre texte. Gardez l’éditeur ouvert et copiez votre réponse avant de libérer du stockage."}
              </p>
            )}
            <div className="finish-counts">
              {session.keys.map((k) => {
                const n = wordCounts[k];
                const r = session.combination.tasks[k];
                return (
                  <div key={k}>
                    <strong>{en ? "Task" : "Tâche"} {TASK_INFO[k].number}</strong>
                    <span>
                      {n} {en ? "words" : "mots"}
                    </span>
                    <span
                      className={`badge ${n >= r.minWords && n <= r.maxWords ? "sage" : "sand"}`}
                    >
                      {n >= r.minWords && n <= r.maxWords
                        ? en
                          ? "Within range"
                          : "Dans la plage"
                        : `${r.minWords}–${r.maxWords} ${en ? "expected" : "attendus"}`}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className={`proofread-check ${proofreadIssues.length ? "has-notes" : "is-clean"}`}>
              <strong>
                {proofreadIssues.length
                  ? en ? "Quick 30-second self-check" : "Relecture rapide (30 secondes)"
                  : en ? "Quick self-check: no obvious formatting or register slips" : "Relecture rapide : aucun oubli évident repéré"}
              </strong>
              {proofreadIssues.length > 0 && (
                <ul>
                  {proofreadIssues.map((item, idx) => (
                    <li key={idx}>
                      {session.keys.length > 1 && (
                        <b>{en ? `Task ${TASK_INFO[item.key].number}` : `Tâche ${TASK_INFO[item.key].number}`} · </b>
                      )}
                      {item.msg}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="modal-actions">
              <button
                autoFocus
                className="button secondary"
                onClick={() => setFinish(false)}
              >
                {en ? "Keep writing" : "Continuer à écrire"}
              </button>
              {saveFailure && downloadButton}
              <button className="button primary" onClick={complete}>
                {en ? "Save my writing" : "Enregistrer mon texte"}
                <ArrowRight size={16} />
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
