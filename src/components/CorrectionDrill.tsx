import { CorrectionPassage } from "./CorrectionPassage";
import { AccentBar } from "./AccentBar";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useWorkspace } from "../context/WorkspaceContext";
import type { MistakeItem } from "../types/aiEvaluation";
import { correctionQueue, matchesCorrection, scheduleCorrection } from "../utils/correctionDrill";

export function CorrectionDrill({ en, focus, onReady }: { en: boolean; onReady?: (ready: boolean) => void; focus?: { cards: (MistakeItem & { answer: string })[]; description: string } }) {
  const { store, getStoredMistakes } = useWorkspace();
  const [queue, setQueue] = useState<ReturnType<typeof correctionQueue>>({ cards: [], total: 0, reviews: 0, next: null });
  const [nextDate, setNextDate] = useState<number | null>(null);
  const [readError, setReadError] = useState(false);
  const date = (value: number) => new Date(value).toLocaleDateString(en ? "en-CA" : "fr-CA", {
    weekday: "short", month: "short", day: "numeric",
  });
  const [stage, setStage] = useState<"ready" | "active" | "done">("ready");
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState("");
  const [matched, setMatched] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const [saveError, setSaveError] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const cards = focus?.cards ?? queue.cards;
  const current = cards[index];
  const refresh = useCallback(() => {
    try {
      setQueue(correctionQueue(getStoredMistakes(), store));
      setReadError(false);
    } catch { setReadError(true); }
  }, [getStoredMistakes, store]);

  useEffect(() => {
    if (focus || stage !== "ready") return;
    refresh();
    const unsubscribe = store.subscribe(refresh);
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(refresh, Math.max(1, Math.min(queue.next ?? Infinity, tomorrow.getTime()) - Date.now()));
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [stage, refresh, store, focus, queue.next]);

  useEffect(() => {
    if (stage === "active") field.current?.focus();
  }, [stage, index]);

  useEffect(() => {
    onReady?.(!readError && queue.total > 0 && stage !== "done");
  }, [readError, queue.total, stage, onReady]);

  function check(reveal: boolean) {
    if (matched !== null || !current) return;
    const correct = !reveal && matchesCorrection(attempt, current.corrected_text);
    setMatched(correct);
    if (correct) setScore(total => total + 1);
    if (focus) return;
    try { setNextDate(scheduleCorrection(store, queue.cards[index], correct)); }
    catch { setSaveError(true); }
  }
  function next() {
    if (index + 1 === cards.length) setStage("done");
    else setIndex(index + 1);
    setAttempt("");
    setMatched(null);
    setNextDate(null);
  }
  if (readError) return <p role="alert">{en ? "Could not load your reviews." : "Impossible de charger vos révisions."}</p>;
  if (!cards.length && (focus || !queue.next)) return null;
  return <section className="correction-drill panel" aria-labelledby="drill-heading">
    <div className="drill-heading">
      <RotateCcw size={20} aria-hidden="true" />
      <h2 id="drill-heading">{focus ? (en ? "Practise this next" : "À travailler en priorité") : en ? "Your mistake trainer" : "Révision personnalisée"}</h2>
    </div>
    {stage === "ready" && <>
      {focus ? <>
        <p>{focus.description}</p>
        <CorrectionPassage card={cards[0]} answer={focus.cards[0].answer} />
      </> : queue.total ? <>
        <strong>{en ? "Due for review" : "À revoir"} · {queue.reviews} &nbsp; {en ? "New" : "Nouvelles"} · {queue.total - queue.reviews}</strong>
        <p>{en
          ? "Rewrite passages from your notebook. Each match moves the next review to 1, 3, 7, then 14 days. Missed passages return tomorrow."
          : "Corrigez des passages de votre carnet. Chaque réussite espace la révision de 1, 3, 7 puis 14 jours. En cas d’erreur, réessayez demain."}</p>
      </> : queue.next && <p>{en ? "All caught up. Next review" : "Vous êtes à jour. Prochaine révision"} · {date(queue.next)}</p>}
      {cards.length > 0 && <button className="button secondary" onClick={() => {
        setStage("active"); setIndex(0); setScore(0); setSaveError(false);
      }}>{focus ? (en ? "Start drill" : "Commencer la révision") : (en ? "Start review" : "Commencer")} ({cards.length}) <ArrowRight size={15} /></button>}
    </>}
    {stage === "active" && current && <>
      <p className="muted" role="status">{index + 1} / {cards.length} · {current.category}</p>
      <CorrectionPassage card={current} answer={focus?.cards[index]?.answer} />
      <form onSubmit={event => { event.preventDefault(); if (attempt.trim()) check(false); }}>
        <label htmlFor="drill-answer">{en ? "Rewrite the highlighted text" : "Réécrivez le passage surligné"}</label>
        {matched === null && (
          <AccentBar
            compact
            en={en}
            onInsert={(char) => {
              const el = field.current;
              if (!el) { setAttempt((prev) => prev + char); return; }
              const start = el.selectionStart ?? attempt.length;
              const end = el.selectionEnd ?? attempt.length;
              setAttempt(attempt.slice(0, start) + char + attempt.slice(end));
              requestAnimationFrame(() => {
                el.focus();
                el.setSelectionRange(start + char.length, start + char.length);
              });
            }}
          />
        )}
        <textarea id="drill-answer" ref={field} lang="fr" spellCheck={false} value={attempt}
          readOnly={matched !== null} onChange={event => setAttempt(event.target.value)} />
        {matched === null && <div className="row wrap">
          <button className="button primary" disabled={!attempt.trim()}>{en ? "Check answer" : "Vérifier"}</button>
          <button className="text-button" type="button" onClick={() => check(true)}>{en ? "Show answer" : "Voir la réponse"}</button>
        </div>}
      </form>
      {matched !== null && <>
        <div className="drill-feedback" role="status">
          <strong>{matched ? (en ? "Matches the correction" : "Conforme à la correction") : (en ? "Suggested correction" : "Correction proposée")}</strong>
          <p lang="fr">{current.corrected_text}</p>
          <p>{current.explanation}</p>
          {!focus && !matched && attempt && <small>{en ? "Other wording may work. Only matches advance the schedule." : "D’autres formulations sont possibles. Seule la correction proposée fait progresser la révision."}</small>}
          {nextDate && <p><strong>{en ? "Next review" : "Prochaine révision"} · {date(nextDate)}</strong></p>}
        </div>
        <button className="button primary" onClick={next}>{index + 1 < cards.length ? (en ? "Next correction" : "Correction suivante") : (en ? "Finish drill" : "Terminer la révision")}</button>
      </>}
    </>}
    {stage === "done" && <>
      <p role="status">{en ? `Drill complete · ${score}/${cards.length} matched from memory.` : `Révision terminée · ${score}/${cards.length} réponses retrouvées de mémoire.`}</p>
      <button className="text-button" onClick={() => {
        if (!focus) refresh();
        setStage("ready");
      }}>{!focus && queue.total > cards.length ? (en ? "See remaining reviews" : "Voir les révisions restantes") : (en ? "Done" : "Fermer")}</button>
    </>}
    {saveError && <p role="alert">{en ? "The browser could not save the next review date." : "La prochaine date de révision n’a pas pu être enregistrée."}</p>}
  </section>;
}
