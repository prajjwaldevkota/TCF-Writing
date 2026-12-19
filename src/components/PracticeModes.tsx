import { Clock3, FilePenLine } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";

export function PracticeModes({ exam, onChange, counts }: {
  exam: boolean;
  onChange: (exam: boolean) => void;
  counts?: [number, number];
}) {
  const en = useLanguage().language === "en";
  return <div className="practice-modes" role="group" aria-label={en ? "Practice mode" : "Mode de pratique"}>
    <button aria-pressed={!exam} onClick={() => onChange(false)}>
      <FilePenLine size={17} />{en ? "Individual tasks" : "Tâches individuelles"}
      {counts && <span>{counts[0]}</span>}
    </button>
    <button aria-pressed={exam} onClick={() => onChange(true)}>
      <Clock3 size={17} />{en ? "Full exams" : "Examens complets"}
      {counts && <span>{counts[1]}</span>}
    </button>
  </div>;
}
