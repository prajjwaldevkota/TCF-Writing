import { AlertTriangle, Check, RotateCcw } from "lucide-react";
import type { PedagogicalTask } from "../services/pedagogicalAssessment";

const FEI_PILLARS = [
  { key: "pragmatic", titleEn: "Task & Coherence", titleFr: "Tâche & cohérence" },
  { key: "sociolinguistic", titleEn: "Tone & Format", titleFr: "Ton & registre" },
  { key: "linguistic", titleEn: "Vocab & Grammar", titleFr: "Lexique & grammaire" },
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
  const missed = (feedback.task_fulfilment_audit || []).filter((a) => !a.met);
  const meetsClb7 = ["B2", "C1", "C2"].includes(feedback.best_estimate || feedback.range?.lower || "");

  return (
    <div className="feedback-level panel compact-grade-card">
      <div className="feedback-level-top">
        <div className="row wrap" style={{ alignItems: "baseline", gap: ".65rem" }}>
          <h2 style={{ margin: 0 }}>
            {gradeLabel ?? (en ? "Level withheld" : "Niveau non estimé")}
          </h2>
          {feedback.range && (
            <span className={`badge ${meetsClb7 ? "sage" : "sand"}`}>
              {meetsClb7 ? (
                <>
                  <Check size={12} aria-hidden="true" />
                  {en ? "CLB 7 ready" : "Niveau NCLC 7+"}
                </>
              ) : (
                en ? "Target: B2 (CLB 7)" : "Objectif : B2 (NCLC 7)"
              )}
            </span>
          )}
        </div>
        {feedback.best_estimate &&
          feedback.range &&
          feedback.range.lower !== feedback.range.upper && (
            <span className="muted text-small">
              {en ? "Range" : "Fourchette"} {feedback.range.lower}–{feedback.range.upper}
            </span>
          )}
      </div>

      <p className="feedback-summary-text">{feedback.feedback}</p>

      {feedback.domain_levels && (
        <div className="pillar-strip" aria-label={en ? "FEI 3-pillar breakdown" : "Grille FEI"}>
          {FEI_PILLARS.map(({ key: domainKey, titleEn, titleFr }) => {
            const lvl = feedback.domain_levels?.[domainKey];
            if (!lvl) return null;
            return (
              <div key={domainKey} className="pillar-chip">
                <span>{en ? titleEn : titleFr}</span>
                <strong className={["B2", "C1", "C2"].includes(lvl) ? "is-target" : ""}>{lvl}</strong>
              </div>
            );
          })}
        </div>
      )}

      {missed.length > 0 && (
        <div className="missed-requirements" role="note">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>
            <strong>{en ? "Missed in prompt:" : "Manque dans la consigne :"}</strong>{" "}
            {missed.map((m) => m.requirement).join(" · ")}
          </span>
        </div>
      )}

      {feedback.withholding_reason && (
        <p className="notice warning" style={{ margin: 0 }}>{feedback.withholding_reason}</p>
      )}

      {!feedback.range && hasChosen && (
        <div className="row wrap" style={{ marginTop: ".35rem" }}>
          <button className="button secondary" disabled={busy} onClick={onRetry}>
            <RotateCcw size={15} />
            {en ? "Request a new review" : "Demander un nouveau bilan"}
          </button>
        </div>
      )}
    </div>
  );
}
