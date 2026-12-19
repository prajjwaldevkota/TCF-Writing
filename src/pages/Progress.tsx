import { useBrowseScroll, useBrowseState } from "../utils/browseState";
import { PracticeModes } from "../components/PracticeModes";
import { taskGrade } from "../utils/taskGrade";

import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FilePenLine,
  Repeat2,
  Target,
} from "lucide-react";
import type { ExamResult } from "../types/exam";
import { useLanguage } from "../context/LanguageContext";
import {
  practiceSummary,
  TASK_KEYS,
  TASK_INFO,
  practicedKeys,
  resultTimestamp,
  formatSessionDate,
} from "../utils/practice";
import { SessionList } from "../components/SessionList";
import { PracticeTracker } from "../components/PracticeTracker";
export function Progress({
  submissions,
  onOpen,
  onPractice,
}: {
  submissions: ExamResult[];
  onOpen: (s: ExamResult) => void;
  onPractice: () => void;
}) {
  const { language } = useLanguage();
  const en = language === "en";
  const summary = practiceSummary(submissions);
  const reviewed = submissions.filter((s) => s.aiEvaluation);
  const revisions = submissions.filter((s) => s.revisionOf);
  const [exam, setExam] = useBrowseState("journal-exam", false);
  const individual = submissions.filter(s => s.isPracticeMode);
  const exams = submissions.filter(s => !s.isPracticeMode);
  const projected = summary.latestProjection;
  const projection = projected?.aiEvaluation?.pedagogical?.mock_projection;
  const latestTask = [...reviewed]
    .sort((a, b) => resultTimestamp(b) - resultTimestamp(a))
    .find(s => {
      const keys = practicedKeys(s);
      return keys.length === 1 && taskGrade(s.aiEvaluation, keys[0]);
    });
  const history = [...submissions]
    .filter((s) => s.aiEvaluation?.pedagogical?.mock_projection)
    .sort((a, b) => resultTimestamp(a) - resultTimestamp(b))
    .slice(-6);
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <h1>{en ? "Practice history" : "Ma progression"}</h1>
        </div>
        <button className="button primary" onClick={onPractice}>
          <FilePenLine size={16} />
          {en ? "New practice" : "Nouvelle séance"}
        </button>
      </div>
      <section className="writing-journal">
        <div className="browse-bar">
          <PracticeModes exam={exam} onChange={setExam} counts={[individual.length, exams.length]} />
          <button className="text-button" onClick={() => document.getElementById("practice-summary")?.scrollIntoView()}>
            {en ? "Practice stats" : "Statistiques"} ↓
          </button>
        </div>
        <Journal key={String(exam)} exam={exam} submissions={exam ? exams : individual} onOpen={onOpen} onPractice={onPractice} />
      </section>
      <div id="practice-summary"><PracticeTracker submissions={submissions} /></div>
      <div className="stat-grid">
        {[
          {
            icon: FilePenLine,
            n: submissions.length,
            label: en ? "Finished sessions" : "Séances terminées",
            color: "sage",
          },
          {
            icon: Check,
            n: reviewed.length,
            label: en ? "AI reviews saved" : "Bilans IA enregistrés",
            color: "sand",
          },
          {
            icon: Repeat2,
            n: revisions.length,
            label: en ? "Revisions written" : "Réécritures réalisées",
            color: "lavender",
          },
          {
            icon: Target,
            n: summary.weekCount,
            label: en ? "Sessions in 7 days" : "Séances sur 7 jours",
            color: "rose",
          },
        ].map(({ icon: Icon, n, label, color }) => (
          <section className="stat-card panel" key={label}>
            <span className={`stat-icon ${color}`}>
              <Icon size={19} />
            </span>
            <strong>{n}</strong>
            <span>{label}</span>
          </section>
        ))}
      </div>
      <div className="progress-grid">
        <section className="panel nclc-progress">
          <div className="section-head">
            <h2>
              {en ? "Writing estimate" : "Estimation en expression écrite"}
            </h2>
          </div>
          {projection ? (
            <>
              <p className="big-nclc">
                NCLC{" "}
                <em>
                  {projection.lower === 3 ? "<4" : projection.lower}–
                  {projection.upper === 10 ? "10+" : projection.upper}
                </em>
              </p>
              <p>
                {en
                  ? "Latest supported full-mock range"
                  : "Dernière plage étayée d’examen blanc"}{" "}
                · {projected && formatSessionDate(projected, language)}
              </p>
              <button
                className="text-button"
                onClick={() => projected && onOpen(projected)}
              >
                {en
                  ? "Read the supporting review"
                  : "Lire le bilan et ses preuves"}
                <ArrowUpRight size={15} />
              </button>
              {history.length > 1 && (
                <div
                  className="range-history"
                  aria-label={
                    en ? "Recent NCLC estimates" : "Estimations NCLC récentes"
                  }
                >
                  {history.map((s) => {
                    const p = s.aiEvaluation!.pedagogical!.mock_projection!;
                    return (
                      <button key={s.id} onClick={() => onOpen(s)}>
                        <span>
                          NCLC {p.lower === 3 ? "<4" : p.lower}–
                          {p.upper === 10 ? "10+" : p.upper}
                        </span>
                        <small>{formatSessionDate(s, language)}</small>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : latestTask ? (
            <>
              <p className="big-nclc">{en ? "CEFR" : "CECRL"} <em>{taskGrade(latestTask.aiEvaluation, practicedKeys(latestTask)[0])}</em></p>
              <p>{en ? "Task" : "Tâche"} {TASK_INFO[practicedKeys(latestTask)[0]].number} · {formatSessionDate(latestTask, language)}</p>
              <button className="text-button" onClick={() => onOpen(latestTask)}>
                {en ? "Read the review" : "Lire le bilan"} <ArrowUpRight size={15} />
              </button>
            </>
          ) : (
            <p>{en ? "Review a writing task to see your estimated CEFR grade." : "Faites évaluer une rédaction pour voir votre niveau CECRL estimé."}</p>
          )}
          <p className="footnote">
            {en
              ? "AI estimates are uncalibrated and non-official. These ranges are not averaged and do not certify readiness."
              : "Estimations IA non calibrées et non officielles. Ces plages ne sont pas moyennées et ne certifient pas votre préparation."}
          </p>
        </section>
        <section className="panel task-balance">
          <div className="section-head">
            <h2>
              {en
                ? "Keep all three in play."
                : "Gardez les trois tâches en jeu."}
            </h2>
          </div>
          <p>
            {en
              ? "A finished response counts as practice, whether or not it has an AI review."
              : "Un texte terminé compte comme séance, avec ou sans correction IA."}
          </p>
          {TASK_KEYS.map((key) => (
            <div key={key}>
              <div className="row between">
                <span>
                  <span className={`task-dot ${TASK_INFO[key].color}`}>
                    {TASK_INFO[key].number}
                  </span>
                  {en ? TASK_INFO[key].en : TASK_INFO[key].fr}
                </span>
                <strong>{summary.counts[key]}</strong>
              </div>
              <div className="balance-bar">
                <span
                  className={TASK_INFO[key].color}
                  style={{
                    width: `${(summary.counts[key] / Math.max(1, ...Object.values(summary.counts))) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </section>
      </div>

    </div>
  );
}


function Journal({ exam, submissions, onOpen, onPractice }: {
  exam: boolean;
  submissions: ExamResult[];
  onOpen: (s: ExamResult) => void;
  onPractice: () => void;
}) {
  const en = useLanguage().language === "en";
  const scope = exam ? "journal-exams" : "journal-tasks";
  useBrowseScroll(scope);
  const [filter, setFilter] = useBrowseState(scope + "-filter", "all");
  const [limit, setLimit] = useBrowseState(scope + "-limit", 12);
  const filtered = submissions.filter(s =>
    filter === "all" || (filter === "revision" && s.revisionOf) ||
    (filter === "pending" && !s.aiEvaluation) ||
    practicedKeys(s).some(key => key === filter)
  );
  return <div className="panel progress-history">
    <div className="section-head">
      <h2>{en ? "Writing journal" : "Journal de rédaction"}</h2>
      <select aria-label={en ? "Filter sessions" : "Filtrer les séances"} value={filter}
        onChange={e => { setFilter(e.target.value); setLimit(12); }}>
        <option value="all">{en ? "All sessions" : "Toutes les séances"}</option>
        {!exam && TASK_KEYS.map(k => <option key={k} value={k}>{en ? "Task" : "Tâche"} {TASK_INFO[k].number}</option>)}
        <option value="revision">{en ? "Revisions" : "Réécritures"}</option>
        <option value="pending">{en ? "Awaiting feedback" : "À corriger"}</option>
      </select>
    </div>
        {filtered.length ? (
          <>
            <SessionList preview sessions={filtered.slice(0, limit)} onOpen={onOpen} />
            {filtered.length > limit && (
              <button
                className="button secondary load-more"
                onClick={() => setLimit(limit + 12)}
              >
                {en ? "Show more" : "Afficher la suite"}
              </button>
            )}
          </>
        ) : (
          <div className="empty-inline">
            <FilePenLine size={27} />
            <h3>
              {en
                ? "No matching sessions"
                : "Aucune séance correspondante"}
            </h3>
            <p>
              {en
                ? "Your finished sessions will appear here."
                : "Vos séances terminées apparaîtront ici."}
            </p>
            <button className="text-button" onClick={onPractice}>
              {en ? "Choose a topic" : "Choisir un sujet"}
              <ArrowRight size={15} />
            </button>
          </div>
        )}
  </div>;
}
