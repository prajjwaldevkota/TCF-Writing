import { CorrectionPassage } from "./CorrectionPassage";
import { AccentBar } from "./AccentBar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { useWorkspace } from "../context/WorkspaceContext";
import type { MistakeItem } from "../types/aiEvaluation";
import {
  correctionQueue,
  evaluateAttempt,
  scheduleCorrection,
  type AttemptVerdict,
} from "../utils/correctionDrill";

export function CorrectionDrill({
  en,
  focus,
  onReady,
}: {
  en: boolean;
  onReady?: (ready: boolean) => void;
  focus?: { cards: (MistakeItem & { answer: string })[]; description: string };
}) {
  const { store, getStoredMistakes } = useWorkspace();
  const [queue, setQueue] = useState<ReturnType<typeof correctionQueue>>({
    cards: [],
    total: 0,
    reviews: 0,
    next: null,
  });
  const [nextDate, setNextDate] = useState<number | null>(null);
  const [readError, setReadError] = useState(false);
  const date = (value: number) =>
    new Date(value).toLocaleDateString(en ? "en-CA" : "fr-CA", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });

  const [stage, setStage] = useState<"ready" | "active" | "done">("ready");
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState("");
  const [verdict, setVerdict] = useState<AttemptVerdict | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [overridden, setOverridden] = useState(false);
  const [outcomes, setOutcomes] = useState<("hit" | "miss")[]>([]);
  const [score, setScore] = useState(0);
  const [saveError, setSaveError] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const cards = focus?.cards ?? queue.cards;
  const current = cards[index];

  const refresh = useCallback(() => {
    try {
      setQueue(correctionQueue(getStoredMistakes(), store));
      setReadError(false);
    } catch {
      setReadError(true);
    }
  }, [getStoredMistakes, store]);

  useEffect(() => {
    if (focus || stage !== "ready") return;
    refresh();
    const unsubscribe = store.subscribe(refresh);
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(
      refresh,
      Math.max(1, Math.min(queue.next ?? Infinity, tomorrow.getTime()) - Date.now()),
    );
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("focus", refresh);
    };
  }, [stage, refresh, store, focus, queue.next]);

  useEffect(() => {
    if (stage === "active" && (!verdict || verdict.status === "almost")) {
      field.current?.focus();
    }
  }, [stage, index, verdict]);

  useEffect(() => {
    onReady?.(!readError && queue.total > 0 && stage !== "done");
  }, [readError, queue.total, stage, onReady]);

  const isLocked = revealed || (verdict !== null && verdict.status !== "almost");
  const isPass = overridden || verdict?.status === "correct";

  function commitSchedule(passed: boolean, force = false) {
    if (focus) return;
    try {
      setNextDate(scheduleCorrection(store, queue.cards[index], passed, Date.now(), force));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }

  function check(showAnswer: boolean) {
    if (!current || isLocked) return;
    if (showAnswer) {
      setRevealed(true);
      setVerdict({ status: "different", diff: [] });
      setOutcomes((prev) => [...prev, "miss"]);
      commitSchedule(false);
      return;
    }
    const result = evaluateAttempt(attempt, current.corrected_text, current.original_text);
    setVerdict(result);
    if (result.status === "almost") {
      // Let the learner fix the missing accent right away without losing their streak.
      return;
    }
    const passed = result.status === "correct";
    if (passed) setScore((total) => total + 1);
    setOutcomes((prev) => [...prev, passed ? "hit" : "miss"]);
    commitSchedule(passed);
  }

  function acceptAlternative() {
    if (!current || isPass) return;
    setOverridden(true);
    setScore((total) => total + 1);
    setOutcomes((prev) => (prev.length ? [...prev.slice(0, -1), "hit"] : ["hit"]));
    commitSchedule(true, true);
  }

  function next() {
    if (index + 1 === cards.length) setStage("done");
    else setIndex(index + 1);
    setAttempt("");
    setVerdict(null);
    setRevealed(false);
    setOverridden(false);
    setNextDate(null);
  }

  function insertAccent(char: string) {
    const el = field.current;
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
  }

  if (readError) {
    return (
      <p role="alert">
        {en ? "Could not load your reviews." : "Impossible de charger vos révisions."}
      </p>
    );
  }
  if (!cards.length && (focus || !queue.next)) return null;

  return (
    <section
      className={`correction-drill panel ${stage === "ready" && !focus ? "is-compact-bar" : ""}`}
      aria-labelledby="drill-heading"
    >
      {stage === "ready" && !focus ? (
        <div className="drill-bar-inner">
          <div className="drill-bar-left">
            <RotateCcw size={18} aria-hidden="true" className="drill-bar-icon" />
            <div>
              <div className="row wrap" style={{ alignItems: "baseline", gap: "0.6rem" }}>
                <h2 id="drill-heading" style={{ margin: 0, fontSize: "1.02rem" }}>
                  {en ? "Your mistake trainer" : "Révision personnalisée"}
                </h2>
                {queue.total > 0 ? (
                  <span className="muted text-small">
                    {en ? "Due" : "À revoir"} · <strong>{queue.reviews}</strong> &nbsp;
                    {en ? "New" : "Nouvelles"} · <strong>{queue.total - queue.reviews}</strong>
                  </span>
                ) : (
                  queue.next && (
                    <span className="muted text-small">
                      {en ? "All caught up · Next:" : "À jour · Prochaine :"} {date(queue.next)}
                    </span>
                  )
                )}
              </div>
            </div>
          </div>
          {cards.length > 0 && (
            <button
              className="button secondary"
              onClick={() => {
                setStage("active");
                setIndex(0);
                setScore(0);
                setOutcomes([]);
                setSaveError(false);
              }}
            >
              {en ? "Start review" : "Commencer"} ({cards.length}) <ArrowRight size={15} />
            </button>
          )}
        </div>
      ) : (
        <div className="drill-heading">
          <RotateCcw size={20} aria-hidden="true" />
          <h2 id="drill-heading">
            {focus
              ? en ? "Practise this next" : "À travailler en priorité"
              : en ? "Your mistake trainer" : "Révision personnalisée"}
          </h2>
        </div>
      )}

      {stage === "ready" && focus && (
        <>
          <p>{focus.description}</p>
          <CorrectionPassage card={cards[0]} answer={focus.cards[0].answer} />
          {cards.length > 0 && (
            <button
              className="button secondary"
              onClick={() => {
                setStage("active");
                setIndex(0);
                setScore(0);
                setOutcomes([]);
                setSaveError(false);
              }}
            >
              {en ? "Start drill" : "Commencer la révision"} ({cards.length}) <ArrowRight size={15} />
            </button>
          )}
        </>
      )}

      {stage === "active" && current && (
        <>
          <div className="drill-progress-header">
            <span className="muted" role="status">
              {index + 1} / {cards.length} · {current.category}
              {"error_type" in current && current.error_type ? ` — ${current.error_type}` : ""}
            </span>
          </div>
          <div className="quiz-steps drill-steps" aria-hidden="true">
            {cards.map((_, i) => (
              <span
                key={i}
                className={
                  i < outcomes.length
                    ? outcomes[i]
                    : i === index
                      ? "active"
                      : ""
                }
              />
            ))}
          </div>

          <CorrectionPassage card={current} answer={focus?.cards[index]?.answer} />

          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (isLocked) next();
              else if (attempt.trim()) check(false);
            }}
          >
            <label htmlFor="drill-answer">
              {en
                ? "Fix the highlighted phrase (or rewrite the sentence)"
                : "Corrigez le passage surligné (ou réécrivez la phrase)"}
            </label>
            {!isLocked && <AccentBar compact en={en} onInsert={insertAccent} />}
            <textarea
              id="drill-answer"
              ref={field}
              lang="fr"
              spellCheck={false}
              value={attempt}
              readOnly={isLocked}
              placeholder={en ? "Type your French correction…" : "Tapez votre correction en français…"}
              onChange={(event) => {
                setAttempt(event.target.value);
                if (verdict?.status === "almost") setVerdict(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (isLocked) next();
                  else if (attempt.trim()) check(false);
                }
              }}
            />
            {!isLocked && (
              <div className="row wrap">
                <button className="button primary" disabled={!attempt.trim()}>
                  <Check size={15} />
                  {en ? "Check answer" : "Vérifier"}
                </button>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => check(true)}
                >
                  {en ? "Show answer" : "Voir la réponse"}
                </button>
              </div>
            )}
          </form>

          {verdict?.status === "almost" && !isLocked && (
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

          {isLocked && (
            <>
              <div
                className={`drill-feedback ${isPass ? "is-correct" : "is-different"}`}
                role="status"
              >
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
                        ? verdict?.reason === "in_sentence"
                          ? en ? "Correct — fix matched in your sentence" : "Correct — correction repérée dans votre phrase"
                          : en ? "Correct!" : "Correct !"
                        : revealed
                          ? en ? "Saved correction" : "Correction enregistrée"
                          : en ? "Different from the saved fix" : "Différent de la correction enregistrée"}
                  </strong>
                </div>

                {!isPass && !revealed && verdict && verdict.diff.length > 0 && (
                  <div className="drill-diff-block">
                    <small className="muted">
                      {en ? "Comparison (red = yours, green = saved fix)" : "Comparaison (rouge = votre saisie, vert = correction)"}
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

                {nextDate && (
                  <p className="drill-next-date">
                    <strong>
                      {en ? "Next review" : "Prochaine révision"} · {date(nextDate)}
                    </strong>
                  </p>
                )}
              </div>

              <div className="row wrap">
                <button className="button primary" onClick={next}>
                  {index + 1 < cards.length
                    ? en ? "Next correction" : "Correction suivante"
                    : en ? "Finish drill" : "Terminer la révision"}{" "}
                  <ArrowRight size={15} />
                </button>
                {!isPass && !revealed && attempt.trim() && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={acceptAlternative}
                  >
                    <Check size={15} />
                    {en ? "My wording is also correct" : "Ma formulation est aussi correcte"}
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}

      {stage === "done" && (
        <>
          <p role="status">
            {en
              ? `Drill complete · ${score}/${cards.length} correct.`
              : `Révision terminée · ${score}/${cards.length} réussites.`}
          </p>
          <button
            className="text-button"
            onClick={() => {
              if (!focus) refresh();
              setStage("ready");
            }}
          >
            {!focus && queue.total > cards.length
              ? en ? "See remaining reviews" : "Voir les révisions restantes"
              : en ? "Done" : "Fermer"}
          </button>
        </>
      )}
      {saveError && (
        <p role="alert">
          {en
            ? "Could not update the review schedule."
            : "Impossible de mettre à jour le calendrier de révision."}
        </p>
      )}
    </section>
  );
}
