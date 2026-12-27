import { RotateCcw } from "lucide-react";
import type { PedagogicalTask } from "../services/pedagogicalAssessment";

const LADDER = [
  { id: "A1", tag: "A1" },
  { id: "A2", tag: "NCLC 4" },
  { id: "B1", tag: "NCLC 5–6" },
  { id: "B2", tag: "NCLC 7–8", target: true },
  { id: "C1", tag: "NCLC 9–10" },
  { id: "C2", tag: "NCLC 10+" },
];

const FEI_PILLARS = [
  { key: "pragmatic", titleEn: "Task & Coherence", titleFr: "Tâche et cohérence" },
  { key: "sociolinguistic", titleEn: "Tone & Format", titleFr: "Ton et registre" },
  { key: "linguistic", titleEn: "Vocab & Grammar", titleFr: "Lexique et grammaire" },
] as const;

export function FeiGradeCard({
  feedback,
  gradeLabel,
  hasChosen,
  busy,
  en,
  onRetry,
}: {
  feedback: PedagogicalTask;
  gradeLabel: string | null;
  hasChosen: boolean;
  busy: boolean;
  en: boolean;
  onRetry: () => void;
}) {
  const ids = LADDER.map((l) => l.id);
  const lo = feedback.range
    ? Math.max(0, ids.indexOf(feedback.range.lower === "A1 not achieved" ? "A1" : feedback.range.lower))
    : -1;
  const hi = feedback.range
    ? Math.max(lo, ids.indexOf(feedback.range.upper === "A1 not achieved" ? "A1" : feedback.range.upper))
    : -1;
  const audit = feedback.task_fulfilment_audit || [];
  const metCount = audit.filter((a) => a.met).length;
  const missed = audit.filter((a) => !a.met);

  return (
    <>
      <div className="feedback-level panel">
        <div className="feedback-level-top">
          <div>
            <span className="eyebrow">
              {en ? "Estimated CEFR grade" : "Niveau CECRL estimé"}
            </span>
            <h2>
              {gradeLabel ??
                (en ? "Insufficient evidence" : "Éléments insuffisants")}
            </h2>
          </div>
          {feedback.best_estimate &&
            feedback.range &&
            feedback.range.lower !== feedback.range.upper && (
              <span className="badge neutral">
                {en ? "Range" : "Fourchette"} · {feedback.range.lower}–
                {feedback.range.upper}
              </span>
            )}
        </div>
        {feedback.range && (
          <div
            className="cefr-ladder"
            aria-label={en ? "CEFR level scale" : "Échelle des niveaux CECRL"}
          >
            {LADDER.map((step, idx) => {
              const inBand = idx >= lo && idx <= hi;
              const isBest = feedback.best_estimate === step.id;
              return (
                <div
                  key={step.id}
                  className={`cefr-step ${inBand ? "is-active" : ""} ${isBest ? "is-best" : ""} ${step.target ? "is-benchmark" : ""}`}
                >
                  <strong>{step.id}</strong>
                  <small>{step.tag}</small>
                </div>
              );
            })}
          </div>
        )}
        <p className="feedback-summary-text">{feedback.feedback}</p>
        {feedback.domains && (
          <div
            className="fei-pillars"
            aria-label={
              en ? "FEI 3-pillar criteria breakdown" : "Grille FEI en 3 critères"
            }
          >
            {FEI_PILLARS.map(({ key: domainKey, titleEn, titleFr }) => {
              const lvl = feedback.domain_levels?.[domainKey];
              return (
                <div key={domainKey} className="fei-pillar-card">
                  <div className="row between">
                    <strong>{en ? titleEn : titleFr}</strong>
                    {lvl && (
                      <span
                        className={`badge ${["B2", "C1", "C2"].includes(lvl) ? "sage" : "neutral"}`}
                      >
                        {lvl}
                      </span>
                    )}
                  </div>
                  <p>{feedback.domains[domainKey]}</p>
                </div>
              );
            })}
          </div>
        )}
        {!!feedback.limiting_evidence?.length && (
          <div className="level-blockers">
            <strong>
              {en
                ? "What held back the next level"
                : "Ce qui bloque le niveau supérieur"}
            </strong>
            <ul>
              {feedback.limiting_evidence.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        {feedback.withholding_reason && (
          <p className="notice warning">{feedback.withholding_reason}</p>
        )}
        {!feedback.range && hasChosen && (
          <div className="feedback-retry">
            <p>
              {en
                ? "A withheld level is not a low grade. You can request a fresh review or copy your work for a tutor. A new review uses API quota."
                : "Un niveau suspendu n’est pas une mauvaise note. Demandez un nouveau bilan ou copiez votre travail pour un tuteur. Un nouveau bilan consomme du quota API."}
            </p>
            <button
              className="button secondary"
              disabled={busy}
              onClick={onRetry}
            >
              <RotateCcw size={15} />
              {en ? "Request a new review" : "Demander un nouveau bilan"}
            </button>
          </div>
        )}
      </div>
      {audit.length > 0 && (
        <div className="panel prompt-checklist-card">
          <div className="row between">
            <strong>
              {en ? "Prompt checklist" : "Points demandés dans la consigne"}
            </strong>
            <span className={`badge ${missed.length === 0 ? "sage" : "sand"}`}>
              {metCount}/{audit.length} {en ? "covered" : "traités"}
            </span>
          </div>
          <div className="prompt-pills">
            {audit.map((item, i) => (
              <span
                key={i}
                className={`prompt-pill ${item.met ? "is-met" : "is-missed"}`}
                title={item.finding}
              >
                {item.met ? "✓" : "✗"} {item.requirement}
              </span>
            ))}
          </div>
          {missed.length > 0 && (
            <ul className="prompt-missed-notes">
              {missed.map((item, i) => (
                <li key={i}>
                  <strong>{item.requirement}:</strong> {item.finding}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
