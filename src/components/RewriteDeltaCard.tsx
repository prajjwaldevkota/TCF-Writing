import { ArrowRight, TrendingUp } from "lucide-react";
import type { PedagogicalTask } from "../services/pedagogicalAssessment";
import { LEVELS } from "../services/pedagogicalAssessment";

const PILLARS = [
  { key: "pragmatic", en: "Task & Coherence", fr: "Tâche" },
  { key: "sociolinguistic", en: "Tone", fr: "Ton" },
  { key: "linguistic", en: "Vocab & Grammar", fr: "Langue" },
] as const;

function levelLabel(task: PedagogicalTask): string | null {
  if (task.best_estimate) return task.best_estimate;
  if (!task.range) return null;
  return task.range.lower === task.range.upper
    ? task.range.lower
    : `${task.range.lower}–${task.range.upper}`;
}

function levelIndex(level?: string | null): number {
  return level ? LEVELS.indexOf(level as (typeof LEVELS)[number]) : -1;
}

export function RewriteDeltaCard({
  before,
  after,
  en,
}: {
  before: PedagogicalTask;
  after: PedagogicalTask;
  en: boolean;
}) {
  const prevLabel = levelLabel(before);
  const nextLabel = levelLabel(after);
  const prevIdx = levelIndex(before.best_estimate ?? before.range?.upper);
  const nextIdx = levelIndex(after.best_estimate ?? after.range?.upper);
  const bandGain = prevIdx >= 0 && nextIdx >= 0 ? nextIdx - prevIdx : 0;

  const prevErrors = before.mistakes.filter((m) => m.kind !== "improvement").length;
  const nextErrors = after.mistakes.filter((m) => m.kind !== "improvement").length;
  const errorDiff = nextErrors - prevErrors;

  const pillarChanges =
    before.domain_levels && after.domain_levels
      ? PILLARS.map((p) => {
          const b = before.domain_levels![p.key];
          const a = after.domain_levels![p.key];
          const delta = levelIndex(a) - levelIndex(b);
          return { ...p, before: b, after: a, delta };
        })
      : [];

  return (
    <section
      className="panel rewrite-delta-card"
      aria-label={en ? "Draft to rewrite progress" : "Évolution après réécriture"}
    >
      <div className="row between wrap">
        <strong className="rewrite-delta-title">
          <TrendingUp size={15} aria-hidden="true" />
          {en ? "Draft 1 → Rewrite progress" : "Évolution Brouillon 1 → Réécriture"}
        </strong>
        <div className="row wrap">
          {prevLabel && nextLabel && (
            <span className={`badge ${bandGain > 0 ? "sage" : "neutral"}`}>
              {prevLabel} <ArrowRight size={12} aria-hidden="true" /> {nextLabel}
              {bandGain > 0 && (en ? ` (+${bandGain} level)` : ` (+${bandGain} niveau)`)}
            </span>
          )}
          <span className={`badge ${errorDiff < 0 ? "sage" : errorDiff > 0 ? "sand" : "neutral"}`}>
            {prevErrors} <ArrowRight size={12} aria-hidden="true" /> {nextErrors}{" "}
            {en ? "errors" : "erreurs"}
          </span>
        </div>
      </div>
      {pillarChanges.length > 0 && (
        <div className="rewrite-delta-pillars">
          {pillarChanges.map((p) => (
            <span
              key={p.key}
              className={`delta-pill ${p.delta > 0 ? "is-up" : ""}`}
            >
              {en ? p.en : p.fr}: <strong>{p.before}</strong> →{" "}
              <strong>{p.after}</strong>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
