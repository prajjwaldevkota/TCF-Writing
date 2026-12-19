import { useState } from "react";
import { ArrowRight, Check, CheckCheck, RotateCcw } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import type { SavedMistake } from "../types/aiEvaluation";
import { matchesCorrection } from "../utils/correctionDrill";
import { CorrectionPassage } from "./CorrectionPassage";

type Props = {
  entries: SavedMistake[];
  reviewed: string[];
  onReview: (id: string) => void;
  onExit: () => void;
};

const size = 5;

export function CorrectionQuiz({ entries, reviewed, onReview, onExit }: Props) {
  const en = useLanguage().language === "en";
  // Keep the round stable when a reviewed card leaves the pending filter.
  const [deck] = useState(() => entries.filter(m => m.original_text?.trim() && m.corrected_text?.trim()));
  const [round, setRound] = useState(() => deck.slice(0, size));
  const [cursor, setCursor] = useState(size);
  const [index, setIndex] = useState(0);
  const [missed, setMissed] = useState<SavedMistake[]>([]);
  const [attempt, setAttempt] = useState("");
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState(false);
  const card = round[index];
  const match = checked && card && matchesCorrection(attempt, card.corrected_text);
  const answered = index + Number(checked);

  function advance(next?: SavedMistake[]) {
    if (next) {
      setRound(next);
      setMissed([]);
      setIndex(0);
    } else {
      setIndex(index + 1);
    }
    setError(false);
    setChecked(false);
    setAttempt("");
  }

  if (!card) return (
    <section className="panel correction-quiz" aria-live="polite">
      <h2>{round.length ? (en ? "Round complete" : "Série terminée") : (en ? "No questions for these filters" : "Aucune question pour ces filtres")}</h2>
      {round.length > 0 && <p>{en ? "Exact matches" : "Réponses identiques à la correction"} · {round.length - missed.length} / {round.length}</p>}
      <div className="row wrap">
        {missed.length > 0 && <button className="button primary" onClick={() => advance(missed)}>
          <RotateCcw size={16} />{en ? "Retry missed questions" : "Revoir mes erreurs"} ({missed.length})
        </button>}
        {cursor < deck.length && <button className="button secondary" onClick={() => {
          advance(deck.slice(cursor, cursor + size));
          setCursor(cursor + size);
        }}>{en ? "Next round" : "Série suivante"} <ArrowRight size={16} /></button>}
        {round.length > 0 && <button className="text-button" onClick={() => advance(round)}>{en ? "Repeat round" : "Refaire la série"}</button>}
        <button className="text-button" onClick={onExit}>{en ? "Back to flashcards" : "Retour aux fiches"}</button>
      </div>
    </section>
  );

  return (
    <section className="panel correction-quiz">
      <div className="row between wrap">
        <strong aria-live="polite">Question {index + 1} / {round.length}</strong>
        <span className="muted">{en ? "Exact matches" : "Réponses exactes"} · {answered - missed.length} / {answered}</span>
      </div>
      <div className="quiz-steps" aria-hidden="true">
        {round.map((item, i) => <span key={i} className={i < answered ? (missed.includes(item) ? "miss" : "hit") : i === index ? "active" : ""} />)}
      </div>
      <div className="quiz-work">
        <div>
          <span className="badge lavender">{card.category}</span>
          <CorrectionPassage card={card} />
          <small className="muted">{card.task_name} · {card.date}</small>
        </div>
        {!checked ? (
          <form onSubmit={event => {
            event.preventDefault();
            if (checked || !attempt.trim()) return;
            if (!matchesCorrection(attempt, card.corrected_text)) setMissed([...missed, card]);
            setChecked(true);
          }}>
            <label className="field-label">
              {en ? "Rewrite only the highlighted text" : "Corrigez uniquement le passage surligné"}
              <textarea key={card.id} lang="fr" spellCheck={false} value={attempt}
                onChange={e => setAttempt(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={en ? "Your correction…" : "Votre correction…"} />
            </label>
            <div className="row wrap">
              <button className="button primary" disabled={!attempt.trim()}><Check size={16} />{en ? "Check answer" : "Vérifier"}</button>
              <button type="button" className="text-button" onClick={() => {
                setMissed([...missed, card]);
                setAttempt("");
                setChecked(true);
              }}>{en ? "I don’t know" : "Je ne sais pas"}</button>
            </div>
          </form>
        ) : (
          <div className="quiz-answer">
            <div role="status">
              <strong>{match ? (en ? "Exact match" : "Réponse exacte") : (en ? "Saved correction" : "Correction enregistrée")}</strong>
              {!match && attempt && <p className="muted">{en ? "Your answer" : "Votre réponse"} · <span lang="fr">{attempt}</span></p>}
              <p className="quiz-target" lang="fr">{card.corrected_text}</p>
              <p>{card.explanation}</p>
              {!match && attempt && <small>{en ? "Other wording may also work. Only exact matches score." : "D’autres formulations sont possibles. Seule la réponse enregistrée rapporte un point."}</small>}
            </div>
            <div className="row wrap">
              <button className="button primary" onClick={() => advance()}>
                {index + 1 === round.length ? (en ? "See results" : "Voir le bilan") : (en ? "Next question" : "Question suivante")} <ArrowRight size={16} />
              </button>
              {!reviewed.includes(card.id) && <button className="text-button" onClick={() => {
                try { onReview(card.id); setError(false); } catch { setError(true); }
              }}><CheckCheck size={16} />{en ? "Mark reviewed" : "Marquer comme revue"}</button>}
            </div>
            {error && <p role="alert">{en ? "Could not save review status." : "Impossible d’enregistrer la révision."}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
