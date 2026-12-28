import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { MistakeItem } from "../types/aiEvaluation";
import { FrenchAudioButton } from "./FrenchAudioButton";

export function AnnotatedAnswer({
  answer,
  mistakes = [],
  en,
  selectedMistake,
  onSelectMistake,
}: {
  answer: string;
  mistakes?: MistakeItem[];
  en: boolean;
  selectedMistake?: MistakeItem | null;
  onSelectMistake?: (mistake: MistakeItem | null) => void;
}) {
  const [internalSelected, setInternalSelected] = useState<MistakeItem | null>(null);
  const selected = selectedMistake !== undefined ? selectedMistake : internalSelected;
  const setSelected = (next: MistakeItem | null) => {
    setInternalSelected(next);
    onSelectMistake?.(next);
  };
  const [mode, setMode] = useState<"annotated" | "fixed">("annotated");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedMistake) return;
    setMode("annotated");
    requestAnimationFrame(() => {
      containerRef.current
        ?.querySelector<HTMLElement>('.annotated-phrase[aria-pressed="true"]')
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [selectedMistake]);
  const occupied: { start: number; end: number }[] = [];
  const matches: { start: number; end: number; mistake: MistakeItem }[] = [];
  for (const mistake of mistakes) {
    const quote = mistake.original_text;
    if (!quote) continue;
    let pos = 0;
    while (pos <= answer.length - quote.length) {
      const start = answer.indexOf(quote, pos);
      if (start < 0) break;
      const end = start + quote.length;
      if (!occupied.some(s => start < s.end && s.start < end)) {
        occupied.push({ start, end });
        matches.push({ start, end, mistake });
        break;
      }
      pos = start + 1;
    }
  }
  matches.sort((a, b) => a.start - b.start || b.end - a.end);

  const nonOverlapping: typeof matches = [];
  let guard = 0;
  for (const item of matches) {
    if (item.start < guard) continue;
    nonOverlapping.push(item);
    guard = item.end;
  }

  const errorCount = nonOverlapping.filter(m => m.mistake.kind !== "improvement").length;
  const upgradeCount = nonOverlapping.length - errorCount;

  let cursor = 0;
  const annotatedPassages = nonOverlapping.map(({ start, end, mistake }) => {
    const before = answer.slice(cursor, start);
    cursor = end;
    const isUpgrade = mistake.kind === "improvement";
    return (
      <Fragment key={start}>
        {before}
        <button
          type="button"
          className={`annotated-phrase ${isUpgrade ? "is-upgrade" : "is-error"}`}
          aria-pressed={selected === mistake}
          onClick={() => setSelected(selected === mistake ? null : mistake)}
        >
          {answer.slice(start, end)}
        </button>
      </Fragment>
    );
  });
  const trailingAnnotated = answer.slice(cursor);

  let fixCursor = 0;
  const fixedPassages = nonOverlapping.map(({ start, end, mistake }) => {
    const before = answer.slice(fixCursor, start);
    fixCursor = end;
    const applyChange = errorCount === 0 || mistake.kind !== "improvement";
    return (
      <Fragment key={start}>
        {before}
        {applyChange ? (
          <ins className="applied-fix" title={`${mistake.original_text} → ${mistake.corrected_text}`}>
            {mistake.corrected_text}
          </ins>
        ) : (
          answer.slice(start, end)
        )}
      </Fragment>
    );
  });
  const trailingFixed = answer.slice(fixCursor);

  const fixedPlainText = (() => {
    let c = 0;
    let out = "";
    for (const { start, end, mistake } of nonOverlapping) {
      out += answer.slice(c, start);
      c = end;
      const applyChange = errorCount === 0 || mistake.kind !== "improvement";
      out += applyChange ? mistake.corrected_text : answer.slice(start, end);
    }
    return out + answer.slice(c);
  })();

  return (
    <>
      {(nonOverlapping.length > 0 || answer.trim().length > 0) && (
        <div className="annotation-toolbar">
          {nonOverlapping.length > 0 && (
            <div className="annotation-mode-toggle" role="group" aria-label={en ? "Draft view" : "Affichage du texte"}>
              <button
                type="button"
                aria-pressed={mode === "annotated"}
                onClick={() => setMode("annotated")}
              >
                {en ? "Highlighted draft" : "Brouillon annoté"}
              </button>
              <button
                type="button"
                aria-pressed={mode === "fixed"}
                onClick={() => { setMode("fixed"); setSelected(null); }}
              >
                {en ? "My text with fixes" : "Mon texte corrigé"}
              </button>
            </div>
          )}
          {mode === "annotated" && nonOverlapping.length > 0 && (
            <div className="annotation-legend">
              {errorCount > 0 && (
                <span className="legend-error">
                  <i></i>
                  {errorCount} {en ? (errorCount === 1 ? "error" : "errors") : (errorCount === 1 ? "erreur" : "erreurs")}
                </span>
              )}
              {upgradeCount > 0 && (
                <span className="legend-upgrade">
                  <i></i>
                  {upgradeCount} {en ? (upgradeCount === 1 ? "style tip" : "style tips") : (upgradeCount === 1 ? "conseil de style" : "conseils de style")}
                </span>
              )}
            </div>
          )}
          <FrenchAudioButton
            text={mode === "fixed" ? fixedPlainText : answer}
            en={en}
            label={en ? "Listen" : "Écouter"}
          />
        </div>
      )}
      {mode === "annotated" ? (
        <div ref={containerRef} className="original-writing" lang="fr">
          {annotatedPassages}
          {trailingAnnotated || (!answer && (en ? "No response was written for this task." : "Aucune réponse rédigée pour cette tâche."))}
        </div>
      ) : (
        <div className="original-writing is-fixed-view" lang="fr">
          {fixedPassages}
          {trailingFixed}
        </div>
      )}
      {mode === "annotated" && selected && mistakes.includes(selected) && (
        <div className="passage-note" role="status">
          <div className="row between">
            <small>{selected.category}</small>
            <span className={`badge ${selected.kind === "improvement" ? "sage" : "rose"}`}>
              {selected.kind === "improvement"
                ? en ? "Optional style upgrade" : "Amélioration facultative"
                : en ? "Grammar / lexical fix" : "Erreur à corriger"}
            </span>
          </div>
          <p>
            <del>{selected.original_text}</del> <ArrowRight size={14} aria-hidden="true" />{" "}
            <strong>{selected.corrected_text}</strong>
          </p>
          <p>{selected.explanation}</p>
        </div>
      )}
    </>
  );
}
