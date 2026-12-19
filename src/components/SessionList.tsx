import { taskGrade } from "../utils/taskGrade";
import { normalizeParagraphText } from "../utils/cleanText";
import { ArrowUpRight } from "lucide-react";
import type { ExamResult } from "../types/exam";
import { formatSessionDate, practicedKeys, TASK_INFO } from "../utils/practice";
import { useLanguage } from "../context/LanguageContext";
export function SessionList({
  sessions,
  onOpen,
}: {
  sessions: ExamResult[];
  onOpen: (result: ExamResult) => void;
}) {
  const { language } = useLanguage();
  const en = language === "en";
  return (
    <div className="session-list">
      {sessions.map((s, i) => {
        const keys = practicedKeys(s);
        // The debate question identifies the set even for unfinished mocks.
        const key = s.isPracticeMode ? (keys[0] ?? "task1") : "task3";
        const prompt = s.combination.tasks?.[key];
        const instruction = normalizeParagraphText(prompt?.instruction).replace(/\s+/g, " ").trim();
        const opening = instruction.split(/(?<=[.!?])\s+/)[0];
        const title = normalizeParagraphText(prompt?.title).trim()
          || (opening.length >= 40 ? opening : instruction)
          || (en ? TASK_INFO[key].en : TASK_INFO[key].fr);
        const label = s.isPracticeMode
          ? (keys.length ? keys : [key]).map(k => `${en ? "Task" : "Tâche"} ${TASK_INFO[k].number}`).join(" + ")
          : en ? "Full exam" : "Examen blanc";
        const range = s.aiEvaluation?.pedagogical?.mock_projection;
        const grade = keys.length === 1 ? taskGrade(s.aiEvaluation, keys[0]) : null;
        return (
          <button
            className="session-row"
            key={s.id || i}
            onClick={() => onOpen(s)}
          >
            <span className="session-type">
              {label}
              {s.revisionOf && <span>{en ? "Revision" : "Réécriture"}</span>}
            </span>
            <span className="session-subject">
              <strong lang="fr">{title}</strong>
              <small>
                {s.month} {s.year} · {en ? "Set" : "Série"}{" "}
                {s.combination.combinationNumber} ·{" "}
                {formatSessionDate(s, language)}
              </small>
            </span>
            <span className={`badge ${s.aiEvaluation ? "sage" : "sand"}`}>
              {grade || (range
                ? `NCLC ${range.lower === 3 ? "<4" : range.lower}–${range.upper === 10 ? "10+" : range.upper}`
                : s.aiEvaluation
                  ? en
                    ? "Reviewed"
                    : "Corrigé"
                  : en
                    ? "Needs review"
                    : "À corriger")}
            </span>
            <ArrowUpRight size={17} />
          </button>
        );
      })}
    </div>
  );
}
