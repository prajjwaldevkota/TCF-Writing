import { useMemo } from "react";
import { useWorkspace } from "../context/WorkspaceContext";
import type { SavedMistake } from "../types/aiEvaluation";

type PassageCard = Pick<SavedMistake, "original_text" | "submission_id" | "task_key">;

export function CorrectionPassage({ card, answer }: { card: PassageCard; answer?: string }) {
  const { getStoredSubmissions } = useWorkspace();
  const { original_text: quote, submission_id, task_key } = card;
  const source = useMemo(() => {
    if (answer !== undefined || !submission_id || !task_key) return answer;
    return getStoredSubmissions().find(result => result.id === submission_id)?.answers?.[task_key];
  }, [answer, submission_id, task_key, getStoredSubmissions]);

  let before = "";
  let after = "";
  if (source && quote) {
    const start = source.indexOf(quote);
    if (start >= 0 && source.indexOf(quote, start + 1) === -1) {
      // Keep the paragraph around the quote, including agreement and antecedent clues.
      before = source.slice(source.lastIndexOf("\n", start - 1) + 1, start);
      const end = start + quote.length;
      const newline = source.indexOf("\n", end);
      after = source.slice(end, newline < 0 ? source.length : newline);
    }
  }
  return <blockquote className="correction-passage" lang="fr">{before}<mark>{quote}</mark>{after}</blockquote>;
}
