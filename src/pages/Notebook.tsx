import { PhraseBank } from "../components/PhraseBank";
import { CorrectionQuiz } from "../components/CorrectionQuiz";
import { CorrectionPassage } from "../components/CorrectionPassage";
import { AccentBar } from "../components/AccentBar";
import { useWorkspace } from "../context/WorkspaceContext";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  Eye,
  NotebookPen,
  RotateCcw,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { evaluateAttempt, type AttemptVerdict } from "../utils/correctionDrill";
import { type CleanupDays } from "../utils/mistakeLifecycle";

export function Notebook({ onPractice }: { onPractice: () => void }) {
  const {
    getReviewedMistakeIds,
    markMistakeReviewed,
    getMistakeLifecycle,
    setMistakeCleanupDays,
    getCleanupCandidates,
    postponeMistakeCleanup,
    initializeReviewedMistakeDates,
    getStoredMistakes,
    deleteStoredMistakes,
  } = useWorkspace();
  const { language } = useLanguage();
  const en = language === "en";
  const [mistakes, setMistakes] = useState(() => getStoredMistakes());
  const [category, setCategory] = useState("all");
  const [reviewed, setReviewed] = useState<string[]>(() => {
    try {
      return getReviewedMistakeIds();
    } catch {
      return [];
    }
  });
  const [onlyPending, setOnlyPending] = useState(false);
  const [quizMode, setQuizMode] = useState(false);
  const [revision, setRevision] = useState(0);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [verdict, setVerdict] = useState<AttemptVerdict | null>(null);
  const [overridden, setOverridden] = useState(false);
  const [attempt, setAttempt] = useState("");
  const [notice, setNotice] = useState("");
  const [cleanupDays, setCleanupDays] = useState<CleanupDays>(() => {
    try {
      initializeReviewedMistakeDates();
      return getMistakeLifecycle().askAfterDays;
    } catch {
      return 30;
    }
  });
  const [cleanupIds, setCleanupIds] = useState<string[]>([]);
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const check = () => {
      try {
        setCleanupIds(getCleanupCandidates(mistakes).map((m) => m.id));
      } catch {
        setNotice(
          en
            ? "Cleanup reminders could not be read."
            : "Impossible de lire les rappels de nettoyage.",
        );
      }
    };
    check();
    const timer = window.setInterval(check, 60 * 60_000);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [mistakes, reviewed, cleanupDays, en]);

  const entries = mistakes.filter(
    (m) =>
      (category === "all" || m.category === category) &&
      (!onlyPending || !reviewed.includes(m.id)),
  );
  const current = entries[Math.min(index, Math.max(0, entries.length - 1))];
  const categoryCounts = Object.entries(
    mistakes.reduce<Record<string, number>>((acc, m) => {
      acc[m.category] = (acc[m.category] || 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const categories = categoryCounts.map(([cat]) => cat);
  const mastered = mistakes.filter((m) => reviewed.includes(m.id)).length;

  const resetCardState = () => {
    setRevealed(false);
    setVerdict(null);
    setOverridden(false);
    setAttempt("");
  };

  const move = (offset: number) => {
    setIndex(Math.max(0, Math.min(entries.length - 1, index + offset)));
    resetCardState();
  };

  const mark = () => {
    if (!current) return;
    try {
      setReviewed(markMistakeReviewed(current.id));
    } catch {
      setNotice(
        en
          ? "Review status could not be saved."
          : "Le statut de révision n’a pas pu être sauvegardé.",
      );
      return;
    }
    resetCardState();
    if (!onlyPending) setIndex(Math.min(index + 1, entries.length - 1));
  };

  const remove = (ids: string[]) => {
    try {
      const next = deleteStoredMistakes(ids);
      setMistakes(next);
      setRevision((v) => v + 1);
      setReviewed(getReviewedMistakeIds());
      setIndex(0);
      resetCardState();
      if (category !== "all" && !next.some((m) => m.category === category)) setCategory("all");
      setNotice(
        en
          ? `${ids.length} correction(s) removed from this notebook.`
          : `${ids.length} correction(s) supprimée(s) de ce carnet.`,
      );
    } catch {
      setNotice(
        en
          ? "The corrections could not be deleted. Please try again."
          : "Impossible de supprimer les corrections. Réessayez.",
      );
    }
  };

  const checkCard = () => {
    if (!current || !attempt.trim()) return;
    const res = evaluateAttempt(attempt, current.corrected_text, current.original_text);
    setVerdict(res);
    if (res.status !== "almost") setRevealed(true);
  };

  const insertAccent = (char: string) => {
    const el = fieldRef.current;
    if (!el) {
      setAttempt((prev) => prev + char);
      return;
    }
    const start = el.selectionStart ?? attempt.length;
    const end = el.selectionEnd ?? attempt.length;
    setAttempt(attempt.slice(0, start) + char + attempt.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + char.length, start + char.length);
    });
  };

  const isPass = overridden || verdict?.status === "correct";

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div className="row wrap" style={{ alignItems: "center", gap: "0.75rem" }}>
          <h1>{en ? "Correction notebook" : "Carnet de corrections"}</h1>
          <span className="badge sage">
            <CheckCheck size={13} />
            {mastered} / {mistakes.length} {en ? "reviewed" : "revues"}
          </span>
        </div>
        {mistakes.length > 0 && (
          <div className="segmented">
            <button
              type="button"
              aria-pressed={!quizMode}
              onClick={() => {
                setQuizMode(false);
                resetCardState();
              }}
            >
              <BookOpen size={14} />
              {en ? "Flashcards" : "Mode fiche"}
            </button>
            <button
              type="button"
              aria-pressed={quizMode}
              onClick={() => {
                setQuizMode(true);
                setIndex(0);
                resetCardState();
              }}
            >
              <Zap size={14} />
              {en ? "Quiz sprint" : "Mode quiz"}
            </button>
          </div>
        )}
      </div>

      <PhraseBank en={en} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {cleanupIds.length > 0 && (
        <div className="notice" role="status">
          <div>
            <p>
              {en
                ? `${cleanupIds.length} correction(s) were reviewed at least ${cleanupDays} days ago. Remove them from your notebook?`
                : `${cleanupIds.length} correction(s) ont été revues il y a au moins ${cleanupDays} jours. Les supprimer du carnet ?`}
            </p>
            <div className="row wrap">
              <button className="button secondary" onClick={() => remove(cleanupIds)}>
                {en ? "Yes, delete these corrections" : "Oui, supprimer ces corrections"}
              </button>
              <button
                className="text-button"
                onClick={() => {
                  try {
                    postponeMistakeCleanup();
                    setCleanupIds([]);
                  } catch {
                    setNotice(
                      en
                        ? "The reminder could not be postponed."
                        : "Impossible de reporter le rappel.",
                    );
                  }
                }}
              >
                {en ? "Keep them · remind me in 7 days" : "Les garder · me rappeler dans 7 jours"}
              </button>
            </div>
          </div>
        </div>
      )}

      {mistakes.length ? (
        <>
          <div className="notebook-toolbar">
            <div className="notebook-toolbar-left">
              <label className="select-field">
                <NotebookPen size={16} />
                <select
                  aria-label={en ? "Correction category" : "Catégorie de correction"}
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setIndex(0);
                    resetCardState();
                  }}
                >
                  <option value="all">
                    {en ? "All categories" : "Toutes les catégories"}
                  </option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={onlyPending}
                  onChange={(e) => {
                    setOnlyPending(e.target.checked);
                    setIndex(0);
                    resetCardState();
                  }}
                />
                {en ? "Pending only" : "Non revues"}
              </label>
              <span className="muted text-small">
                {entries.length} {en ? (entries.length === 1 ? "card" : "cards") : (entries.length === 1 ? "fiche" : "fiches")}
              </span>
            </div>

            <div className="notebook-toolbar-right">
              <select
                aria-label={en ? "Cleanup reminder" : "Rappel de nettoyage"}
                value={cleanupDays}
                onChange={(event) => {
                  const days = Number(event.target.value) as CleanupDays;
                  try {
                    setMistakeCleanupDays(days);
                    setCleanupDays(days);
                  } catch {
                    setNotice(
                      en
                        ? "The reminder preference could not be saved."
                        : "Impossible d’enregistrer ce réglage.",
                    );
                  }
                }}
              >
                <option value={0}>{en ? "Auto-cleanup: Off" : "Nettoyage : Désactivé"}</option>
                <option value={30}>{en ? "Cleanup: 30d" : "Nettoyage : 30j"}</option>
                <option value={90}>{en ? "Cleanup: 90d" : "Nettoyage : 90j"}</option>
              </select>
              {mastered > 0 && (
                <button
                  className="text-button"
                  onClick={() => {
                    const ids = mistakes.filter((m) => reviewed.includes(m.id)).map((m) => m.id);
                    if (
                      window.confirm(
                        en
                          ? `Delete ${ids.length} reviewed correction(s) from this notebook?`
                          : `Supprimer ${ids.length} correction(s) revue(s) de ce carnet ?`,
                      )
                    ) {
                      remove(ids);
                    }
                  }}
                >
                  <Trash2 size={14} />
                  {en ? "Clear reviewed" : "Vider les revues"}
                </button>
              )}
            </div>
          </div>

          {categoryCounts.length > 1 && (
            <div className="weakness-chips" role="group" aria-label={en ? "Filter by recurring weakness" : "Filtrer par point faible"}>
              <span className="weakness-chips-label">
                {en ? "Top weaknesses:" : "Points à travailler :"}
              </span>
              <button
                type="button"
                className={`weakness-chip ${category === "all" ? "active" : ""}`}
                onClick={() => {
                  setCategory("all");
                  setIndex(0);
                  resetCardState();
                }}
              >
                {en ? "All" : "Toutes"} <span>{mistakes.length}</span>
              </button>
              {categoryCounts.slice(0, 5).map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  className={`weakness-chip ${category === cat ? "active" : ""}`}
                  onClick={() => {
                    setCategory(cat);
                    setIndex(0);
                    resetCardState();
                  }}
                >
                  {cat} <span>{count}</span>
                </button>
              ))}
            </div>
          )}

          {quizMode ? (
            <CorrectionQuiz
              key={JSON.stringify([category, onlyPending, revision])}
              entries={entries}
              reviewed={reviewed}
              onReview={(id) => setReviewed(markMistakeReviewed(id))}
              onExit={() => setQuizMode(false)}
            />
          ) : current ? (
            <div className="revision-card panel">
              <div className="row between">
                <span className="badge lavender">{current.category}</span>
                <span className="muted text-small">
                  {Math.min(index + 1, entries.length)} / {entries.length}
                </span>
              </div>

              <CorrectionPassage card={current} />

              <div className="field-label">
                <span>
                  {en
                    ? "Fix the highlighted phrase (or rewrite the sentence)"
                    : "Corrigez le passage surligné (ou réécrivez la phrase)"}
                </span>
                {!revealed && <AccentBar compact en={en} onInsert={insertAccent} />}
                <textarea
                  ref={fieldRef}
                  value={attempt}
                  readOnly={revealed}
                  spellCheck={false}
                  onChange={(e) => {
                    setAttempt(e.target.value);
                    if (verdict?.status === "almost") setVerdict(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (revealed) move(1);
                      else if (attempt.trim()) checkCard();
                    }
                  }}
                  lang="fr"
                  placeholder={
                    en
                      ? "Type your correction and press Enter…"
                      : "Tapez votre correction puis Entrée…"
                  }
                />
              </div>

              {verdict?.status === "almost" && !revealed && (
                <div className="drill-feedback is-almost" role="status">
                  <div className="drill-feedback-head">
                    <AlertTriangle size={17} aria-hidden="true" />
                    <strong>
                      {en
                        ? "Almost! Check the French accent(s) and try again."
                        : "Presque ! Vérifiez les accents et réessayez."}
                    </strong>
                  </div>
                  <p className="drill-diff" lang="fr">
                    {verdict.diff.map((tok, i) => (
                      <span key={i} className={`diff-tok is-${tok.kind}`}>
                        {tok.text}{" "}
                      </span>
                    ))}
                  </p>
                </div>
              )}

              {!revealed ? (
                <div className="row wrap">
                  <button
                    className="button primary"
                    disabled={!attempt.trim()}
                    onClick={checkCard}
                  >
                    <Check size={15} />
                    {en ? "Check answer" : "Vérifier"}
                  </button>
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => {
                      setVerdict(null);
                      setRevealed(true);
                    }}
                  >
                    <Eye size={15} />
                    {en ? "Show correction" : "Voir la correction"}
                  </button>
                </div>
              ) : (
                <div className="revealed-correction" style={{ display: "grid", gap: "0.75rem" }}>
                  <div
                    className={`drill-feedback ${verdict ? (isPass ? "is-correct" : "is-different") : ""}`}
                    role="status"
                  >
                    {verdict && (
                      <div className="drill-feedback-head">
                        {isPass ? (
                          <CheckCircle2 size={18} aria-hidden="true" />
                        ) : (
                          <XCircle size={18} aria-hidden="true" />
                        )}
                        <strong>
                          {overridden
                            ? en ? "Counted as valid alternative" : "Validé comme formulation correcte"
                            : isPass
                              ? verdict.reason === "in_sentence"
                                ? en ? "Correct — fix matched in your sentence" : "Correct — correction repérée dans votre phrase"
                                : en ? "Correct!" : "Correct !"
                              : en ? "Different from the saved fix" : "Différent de la correction enregistrée"}
                        </strong>
                      </div>
                    )}

                    {verdict && !isPass && verdict.diff.length > 0 && (
                      <div className="drill-diff-block">
                        <small className="muted">
                          {en
                            ? "Comparison (red = yours, green = saved fix)"
                            : "Comparaison (rouge = votre saisie, vert = correction)"}
                        </small>
                        <p className="drill-diff" lang="fr">
                          {verdict.diff.map((tok, i) => (
                            <span key={i} className={`diff-tok is-${tok.kind}`}>
                              {tok.text}{" "}
                            </span>
                          ))}
                        </p>
                      </div>
                    )}

                    <p className="drill-target" lang="fr">
                      {current.corrected_text}
                    </p>
                    <p className="drill-explanation">{current.explanation}</p>
                  </div>

                  <div className="row wrap">
                    <button className="button primary" onClick={mark}>
                      <CheckCheck size={15} />
                      {en ? "Mark reviewed & next" : "Marquer comme revue"}
                    </button>
                    {verdict && !isPass && attempt.trim() && (
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setOverridden(true)}
                      >
                        <Check size={15} />
                        {en ? "My wording is also correct" : "Ma formulation est aussi correcte"}
                      </button>
                    )}
                    <button className="button secondary" onClick={() => move(1)}>
                      <RotateCcw size={14} />
                      {en ? "Keep for later" : "Revoir plus tard"}
                    </button>
                  </div>
                </div>
              )}

              <div className="revision-card-footer">
                <button
                  className="icon-button"
                  disabled={index === 0}
                  onClick={() => move(-1)}
                  aria-label={en ? "Previous correction" : "Correction précédente"}
                >
                  <ArrowLeft size={18} />
                </button>
                <div className="footer-meta">
                  <span>
                    {current.task_name} · {current.date}
                  </span>
                  <button className="text-button" onClick={() => remove([current.id])}>
                    <Trash2 size={14} />
                    {en ? "Delete" : "Supprimer"}
                  </button>
                </div>
                <button
                  className="icon-button"
                  disabled={index >= entries.length - 1}
                  onClick={() => move(1)}
                  aria-label={en ? "Next correction" : "Correction suivante"}
                >
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>
          ) : (
            <div className="empty-state panel">
              <CheckCheck size={32} />
              <h2>{en ? "All caught up." : "Tout est revu."}</h2>
              <p>
                {en
                  ? "Try another category or return to your writing."
                  : "Essayez une autre catégorie ou reprenez la rédaction."}
              </p>
              <button className="button primary" onClick={onPractice}>
                {en ? "Back to practice" : "Retour à la pratique"}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state panel notebook-empty">
          <NotebookPen size={34} />
          <h2>{en ? "No corrections yet" : "Aucune correction pour le moment"}</h2>
          <p>
            {en
              ? "Finish a writing practice and request feedback. Verified corrections will be saved here."
              : "Terminez une rédaction et demandez un bilan. Les corrections vérifiées apparaîtront ici."}
          </p>
          <button className="button primary" onClick={onPractice}>
            {en ? "Choose a topic" : "Choisir un sujet"}
            <ArrowRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
