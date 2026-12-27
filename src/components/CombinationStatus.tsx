import { CheckCircle2, ListChecks } from "lucide-react";
import type { TaskKey } from "../types/exam";
import type { CombinationProgress } from "../utils/practice";

export function CombinationStatus({
  progress,
  en,
  task,
}: {
  progress?: CombinationProgress;
  en: boolean;
  task?: TaskKey | "exam";
}) {
  if (!progress) return null;
  const count = progress.tasks.size;
  const Icon = count === 3 ? CheckCircle2 : ListChecks;
  let label = en ? `${count}/3 tasks practised` : `${count}/3 tâches travaillées`;
  if (progress.mockCompleted) label = en ? "Mock completed" : "Examen blanc terminé";
  else if (count === 3) label = en ? "Set completed" : "Série terminée";
  const best = task && task !== "exam" ? progress.bestLevels?.[task] : undefined;
  return (
    <>
      <span className={`badge ${count === 3 ? "sage" : "sand"}`}>
        <Icon size={14} aria-hidden="true" /> {label}
      </span>
      {best && (
        <span className={`badge ${["B2", "C1", "C2"].includes(best) ? "sage" : "sand"}`}>
          {en ? `Best: ${best}` : `Meilleur : ${best}`}
        </span>
      )}
    </>
  );
}
