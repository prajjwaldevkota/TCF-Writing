import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { ExamResult, TaskKey } from "../types/exam";
import { useWorkspace } from "../context/WorkspaceContext";
import { formatSessionDate, TASK_INFO } from "../utils/practice";
import { PHRASES, phraseList } from "../utils/workspaceStorage";
import { studyCoach, dailyPlan } from "../utils/studyCoach";

type Props = { submissions: ExamResult[]; en: boolean };

export function Readiness({ submissions, en, onOpen }: Props & { onOpen: (s: ExamResult) => void }) {
  const { mocks, recurring, reviewed } = useMemo(() => studyCoach(submissions), [submissions]);
  const met = mocks.filter(m => m.band === "met").length;
  const overlap = mocks.filter(m => m.band === "overlap").length;
  return <section className="panel readiness">
    <div>
      <h2>{en ? "NCLC 7 readiness" : "Objectif NCLC 7"}</h2>
      {mocks.length ? <>
        <p><strong>{met} / {mocks.length}</strong> {en ? "recent mock ranges entirely at NCLC 7 or above" : "fourchettes récentes entièrement au niveau NCLC 7 ou plus"}</p>
        <div className="range-strip">
          {mocks.map(({result, range, band}, i) => <button key={result.id || i} className={band}
            onClick={() => onOpen(result)}>
            {range.lower === 3 ? "<4" : range.lower}–{range.upper === 10 ? "10+" : range.upper}
            <small>{formatSessionDate(result, en ? "en" : "fr")}</small>
          </button>)}
        </div>
        <p className="muted">{en ? `${overlap} overlap the target · ${mocks.length - met - overlap} below. Newest first. Select a range to read the review.` :
          `${overlap} à cheval sur le seuil · ${mocks.length - met - overlap} en dessous. Du plus récent au plus ancien. Ouvrez une fourchette pour lire le bilan.`}</p>
        <small>{en ? "Unofficial estimates. Up to 10 complete mocks, including rewrites." : "Estimations indicatives sur 10 examens blancs complets au maximum, réécritures comprises."}</small>
      </> : <p>{en ? "Complete all three tasks and request feedback to see your first estimate." : "Terminez les trois tâches et demandez un bilan pour obtenir une première estimation."}</p>}
    </div>
    <div>
      <h2>{en ? "Recurring errors" : "Erreurs récurrentes"}</h2>
      {recurring.length ? <>
        <p>{en ? `Seen in your last ${reviewed} checked sessions` : `Sur vos ${reviewed} dernières séances vérifiées`}</p>
        {recurring.map(p => <details key={p.name}>
          <summary>{p.name} · {p.sessions.size} / {reviewed}</summary>
          <p lang="fr"><del>{p.original}</del> → <strong>{p.correction}</strong></p>
          <button className="text-button" onClick={() => onOpen(p.result)}>{en ? "View writing" : "Voir la rédaction"}</button>
        </details>)}
      </> : <p>{en ? "A pattern appears after the same error type is verified in two different sessions." : "Un type d’erreur apparaît ici après vérification dans deux séances distinctes."}</p>}
    </div>
  </section>;
}

export function DailyCoach({ submissions, en, drill, onPractice, onProgress }: Props & {
  drill: boolean; onPractice: (task: TaskKey | "exam") => void; onProgress: () => void;
}) {
  const { store } = useWorkspace();
  const { recurring, priority } = useMemo(() => studyCoach(submissions), [submissions]);
  const [minutes, setMinutes] = useState(() => {
    try { return Number(store.getItem("coach_minutes")) || 30; } catch { return 30; }
  });
  const [exam, setExam] = useState(() => {
    try { return store.getItem("coach_date") || ""; } catch { return ""; }
  });
  const [failed, setFailed] = useState(false);
  function save(key: string, value: string) {
    try { store.setItem(key, value); setFailed(false); } catch { setFailed(true); }
  }
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = exam ? (Date.parse(exam) - today) / 86400000 : null;
  let phrases = false;
  try { phrases = phraseList(JSON.parse(store.getItem(PHRASES) || "[]")).length > 0; } catch { /* Notebook reports the read error. */ }
  const plan = dailyPlan(priority, minutes, drill, phrases, days);
  const info = plan.task === "exam" ? null : TASK_INFO[plan.task];
  const focus = recurring[0];
  return <section className="panel daily-coach">
    <div className="coach-controls">
      <h2>{en ? "Today’s plan" : "Programme du jour"}</h2>
      <select aria-label={en ? "Available time" : "Temps disponible"} value={minutes} onChange={e => {
        setMinutes(Number(e.target.value)); save("coach_minutes", e.target.value);
      }}>{[15,20,25,30,45,60].map(n => <option key={n} value={n}>{n} min</option>)}</select>
      <label>{en ? "Exam date" : "Date d’examen"} <input type="date" value={exam} onChange={e => {
        setExam(e.target.value); save("coach_date", e.target.value);
      }}/></label>
      {days !== null && days >= 0 && <strong>{en ? `Days left · ${days}` : `Jours restants · ${days}`}</strong>}
    </div>
    {failed && <small role="alert">{en ? "Settings could not be saved." : "Réglages non enregistrés."}</small>}
    {focus && <button className="text-button" onClick={onProgress}>
      {en ? "Recurring error" : "Erreur récurrente"} · {focus.name} ({focus.sessions.size} {en ? "sessions" : "séances"}) <ArrowRight size={15}/>
    </button>}
    <div className="plan-actions">
      {plan.drill && <button onClick={() => document.getElementById("drill-heading")?.scrollIntoView({block:"center"})}>{en ? "Review mistakes" : "Revoir mes erreurs"} · 5 min</button>}
      {plan.phrases && <a href="#/notebook/phrases">{en ? "Recall phrases" : "Réviser mes expressions"} · 5 min</a>}
      <button onClick={() => onPractice(plan.task)}>{info ? (en ? info.en : info.fr) : (en ? "Full mock exam" : "Examen blanc")} · {info?.minutes ?? 60} min <ArrowRight size={15}/></button>
    </div>
  </section>;
}
