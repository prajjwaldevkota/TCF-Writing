import { Fragment, useMemo, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { revisionDiff } from "../utils/revisionDiff";
import { countFrenchWords } from "../utils/wordCount";
import type { PedagogicalTask } from "../services/pedagogicalAssessment";

function formatRange(range?: { lower: string; upper: string } | null): string {
  if (!range) return "";
  return range.lower === range.upper ? range.lower : `${range.lower}–${range.upper}`;
}

export function RevisionComparison({ before, after, priorities, beforeFeedback, afterFeedback, en }: {
  before: string;
  after: string;
  priorities?: string[];
  beforeFeedback?: PedagogicalTask | null;
  afterFeedback?: PedagogicalTask | null;
  en: boolean;
}) {
  const [open, setOpen] = useState(false);
  const spans = useMemo(() => open && before !== after ? revisionDiff(before, after) : [], [before, after, open]);
  const prevLevel = formatRange(beforeFeedback?.range);
  const nextLevel = formatRange(afterFeedback?.range);
  const prevErrors = beforeFeedback?.mistakes?.filter(m => m.kind !== "improvement").length;
  const nextErrors = afterFeedback?.mistakes?.filter(m => m.kind !== "improvement").length;
  const hasProgressSummary = Boolean((prevLevel && nextLevel) || (prevErrors != null && nextErrors != null));

  return (
    <div className="revision-comparison-block">
      {hasProgressSummary && (
        <div className="rewrite-progress-strip" role="status">
          {prevLevel && nextLevel && (
            <span className="row" style={{ gap: "0.35rem", alignItems: "center" }}>
              <span>{en ? "Level" : "Niveau"}:</span>
              <strong>{prevLevel}</strong>
              <ArrowRight size={13} aria-hidden="true" />
              <strong>{nextLevel}</strong>
            </span>
          )}
          {prevErrors != null && nextErrors != null && (
            <span>
              {en ? "Errors" : "Erreurs"}:{" "}
              <strong>
                {prevErrors} → {nextErrors}
              </strong>
              {nextErrors < prevErrors && (
                <> ({prevErrors - nextErrors} {en ? "fixed" : "en moins"})</>
              )}
            </span>
          )}
        </div>
      )}
      <details className="draft-comparison" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>{en ? "Compare the two drafts" : "Comparer les deux versions"} <ChevronDown size={16} /></summary>
        {open && <>
          {!!priorities?.length && <div className="comparison-priorities">
            <h4>{en ? "Priorities from your previous review" : "Priorités du bilan précédent"}</h4>
            <ul>{priorities.map((priority, i) => <li key={i}>{priority}</li>)}</ul>
          </div>}
          {before === after ? (
            <p>{en ? "The two versions are identical." : "Les deux versions sont identiques."}</p>
          ) : <div className="comparison-versions">
            {(["removed", "added"] as const).map(change => {
              const previous = change === "removed";
              const answer = previous ? before : after;
              const words = countFrenchWords(answer);
              return <section key={change}>
                <h4>{previous ? (en ? "Previous version" : "Version précédente") : (en ? "Rewrite" : "Réécriture")}</h4>
                <small>{words} {en ? (words === 1 ? "word" : "words") : (words === 1 ? "mot" : "mots")}</small>
                <p>{!answer ? (en ? "Empty response" : "Réponse vide") : spans.map((span, i) => {
                  if (span.change === "same") return <Fragment key={i}>{span.text}</Fragment>;
                  if (span.change !== change) return null;
                  return previous ? <del key={i}>{span.text}</del> : <ins key={i}>{span.text}</ins>;
                })}</p>
              </section>;
            })}
          </div>}
        </>}
      </details>
    </div>
  );
}
