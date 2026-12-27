import { Clock3 } from "lucide-react";
import type { TaskKey } from "../types/exam";
import { TASK_INFO, TASK_KEYS } from "../utils/practice";
import { formatTime } from "../utils/wordCount";

const BENCHMARKS: Record<TaskKey, number> = {
  task1: 12 * 60,
  task2: 20 * 60,
  task3: 28 * 60,
};

export function ExamPacingCard({
  taskTimeSeconds,
  en,
}: {
  taskTimeSeconds: Partial<Record<TaskKey, number>>;
  en: boolean;
}) {
  if (!TASK_KEYS.some((k) => (taskTimeSeconds[k] || 0) > 0)) return null;
  const t1 = taskTimeSeconds.task1 || 0;
  const t2 = taskTimeSeconds.task2 || 0;
  const t3 = taskTimeSeconds.task3 || 0;
  const task3Squeezed = t3 > 0 && t3 < 18 * 60 && (t1 > 15 * 60 || t2 > 23 * 60);

  return (
    <section
      className="panel exam-pacing"
      aria-label={en ? "Mock exam time pacing" : "Répartition du temps d’examen"}
    >
      <div className="section-head">
        <h3>
          <Clock3 size={16} aria-hidden="true" />
          {en ? "Time pacing across tasks" : "Répartition du temps par tâche"}
        </h3>
        <small className="muted">
          {en
            ? "Recommended 60-min split: ~12m / ~20m / ~28m"
            : "Repère sur 60 min : ~12 min / ~20 min / ~28 min"}
        </small>
      </div>
      <div className="pacing-grid">
        {TASK_KEYS.map((k) => {
          const spent = taskTimeSeconds[k] || 0;
          const target = BENCHMARKS[k];
          const over = spent > target + 180;
          return (
            <div key={k} className={`pacing-cell ${over ? "is-over" : ""}`}>
              <div className="row between">
                <strong>
                  {en ? "Task" : "Tâche"} {TASK_INFO[k].number}
                </strong>
                <span>
                  {formatTime(spent)}{" "}
                  <small>/ ~{Math.round(target / 60)}m</small>
                </span>
              </div>
              <div className="pacing-bar" aria-hidden="true">
                <span
                  style={{
                    width: `${Math.min(100, Math.round((spent / target) * 100))}%`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {task3Squeezed && (
        <p className="pacing-tip">
          {en
            ? "Tasks 1–2 ran past their target, leaving under 18 minutes for Task 3. Aim to wrap Task 1 in ~12 min and Task 2 in ~20 min so Task 3 gets ~28 min."
            : "Les tâches 1 et 2 ont dépassé le repère, laissant moins de 18 minutes pour la tâche 3. Visez ~12 min (tâche 1) et ~20 min (tâche 2) pour garder ~28 min sur la tâche 3."}
        </p>
      )}
    </section>
  );
}
