import { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCheck,
  CheckCircle2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import type { SavedMistake } from "../types/aiEvaluation";
import { evaluateAttempt, type AttemptVerdict } from "../utils/correctionDrill";
import { CorrectionPassage } from "./CorrectionPassage";
import { AccentBar } from "./AccentBar";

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
  const [deck] = useState(() =>
    entries.filter((m) => m.original_text?.trim() && m.corrected_text?.trim()),
  );
  const [round, setRound] = useState(() => deck.slice(0, size));
  const [cursor, setCursor] = useState(size);
  const [index, setIndex] = useState(0);
  const [missed, setMissed] = useState<SavedMistake[]>([]);
  const [attempt, setAttempt] = useState("");
  const [verdict, setVerdict] = useState<AttemptVerdict | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [overridden, setOverridden] = useState(false);
  const [error, setError] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const card = round[index];
  const checked = revealed || (verdict !== null && verdict.status !== "almost");
  const isPass = overridden || verdict?.status === "correct";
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
    setVerdict(null);
    setRevealed(false);
    setOverridden(false);
    setAttempt("");
  }

  function submitAttempt() {
    if (!card || checked || !attempt.trim()) return;
    const result = evaluateAttempt(attempt, card.corrected_text, card.original_text);
    setVerdict(result);
    if (result.status === "almost") return;
    if (result.status !== "correct") setMissed((prev) => [...prev, card]);
  }

  function acceptAlternative() {
    if (!card || isPass) return;
    setOverridden(true);
    setMissed((prev) => prev.filter((item) => item !== card));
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

  if (!card) {
    return (
      <section className="panel correction-quiz" aria-live="polite">
        <h2>
          {round.length
            ? en ? "Round complete" : "Série terminée"
            : en ? "No questions for these filters" : "Aucune question pour ces filtres"}
        </h2>
        {round.length > 0 && (
          <p>
            {en ? "Correct answers" : "Réponses correctes"} · {round.length - missed.length} /{" "}
            {round.length}
          </p>
        )}
        <div className="row wrap">
          {missed.length > 0 && (
            <button className="button primary" onClick={() => advance(missed)}>
              <RotateCcw size={16} />
              {en ? "Retry missed questions" : "Revoir mes erreurs"} ({missed.length})
            </button>
          )}
          {cursor < deck.length && (
            <button
              className="button secondary"
              onClick={() => {
                advance(deck.slice(cursor, cursor + size));
                setCursor(cursor + size);
              }}
            >
              {en ? "Next round" : "Série suivante"} <ArrowRight size={16} />
            </button>
          )}
          {round.length > 0 && (
            <button className="text-button" onClick={() => advance(round)}>
              {en ? "Repeat round" : "Refaire la série"}
            </button>
          )}
          <button className="text-button" onClick={onExit}>
            {en ? "Back to flashcards" : "Retour aux fiches"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel correction-quiz">
      <div className="row between wrap">
        <strong aria-live="polite">
          Question {index + 1} / {round.length}
        </strong>
        <span className="muted">
          {en ? "Correct" : "Réussites"} · {answered - missed.length} / {answered}
        </span>
      </div>
      <div className="quiz-steps" aria-hidden="true">
        {round.map((item, i) => (
          <span
            key={i}
            className={
              i < answered
                ? missed.includes(item)
                  ? "miss"
                  : "hit"
                : i === index
                  ? "active"
                  : ""
            }
          />
        ))}
      </div>
      <div className="quiz-work">
        <div>
          <span className="badge lavender">{card.category}</span>
          <CorrectionPassage card={card} />
          <small className="muted">
            {card.task_name} · {card.date}
          </small>
        </div>

        {!checked ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitAttempt();
            }}
          >
            <label className="field-label">
              {en
                ? "Fix the highlighted phrase (or rewrite the sentence)"
                : "Corrigez le passage surligné (ou réécrivez la phrase)"}
              <AccentBar compact en={en} onInsert={insertAccent} />
              <textarea
                key={card.id}
                ref={field}
                lang="fr"
                spellCheck={false}
                value={attempt}
                onChange={(e) => {
                  setAttempt(e.target.value);
                  if (verdict?.status === "almost") setVerdict(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitAttempt();
                  }
                }}
                placeholder={en ? "Your French correction…" : "Votre correction en français…"}
              />
            </label>

            {verdict?.status === "almost" && (
              <div className="drill-feedback is-almost" role="status">
                <div className="drill-feedback-head">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <strong>
                    {en
                      ? "Almost! Check the accent(s) and try again."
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

            <div className="row wrap">
              <button className="button primary" disabled={!attempt.trim()}>
                <Check size={16} />
                {en ? "Check answer" : "Vérifier"}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setMissed((prev) => [...prev, card]);
                  setAttempt("");
                  setRevealed(true);
                  setVerdict({ status: "different", diff: [] });
                }}
              >
                {en ? "I don’t know" : "Je ne sais pas"}
              </button>
            </div>
          </form>
        ) : (
          <div className="quiz-answer">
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

              <p className="quiz-target" lang="fr">
                {card.corrected_text}
              </p>
              <p className="drill-explanation">{card.explanation}</p>
            </div>

            <div className="row wrap">
              <button className="button primary" onClick={() => advance()}>
                {index + 1 === round.length
                  ? en ? "See results" : "Voir le bilan"
                  : en ? "Next question" : "Question suivante"}{" "}
                <ArrowRight size={16} />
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
              {!reviewed.includes(card.id) && (
                <button
                  className="text-button"
                  onClick={() => {
                    try {
                      onReview(card.id);
                      setError(false);
                    } catch {
                      setError(true);
                    }
                  }}
                >
                  <CheckCheck size={16} />
                  {en ? "Mark reviewed" : "Marquer comme revue"}
                </button>
              )}
            </div>
            {error && (
              <p role="alert">
                {en
                  ? "Could not save review status."
                  : "Impossible d’enregistrer la révision."}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
