import { useState } from "react";

const FRENCH_CHARS = [
  "é", "è", "ê", "ë", "à", "â", "ç", "î", "ï", "ô", "ù", "û", "œ", "«", "»",
];

export function AccentBar({
  en,
  onInsert,
  id,
  compact = false,
}: {
  en: boolean;
  onInsert: (character: string) => void;
  id?: string;
  compact?: boolean;
}) {
  const [uppercase, setUppercase] = useState(false);
  return (
    <div
      className={`writing-accents ${compact ? "is-compact" : ""}`}
      id={id}
      aria-label={en ? "French accents" : "Accents français"}
    >
      <button
        type="button"
        className="writing-accent-case"
        aria-label={en ? "Uppercase accents" : "Accents majuscules"}
        title={en ? "Uppercase accents" : "Accents majuscules"}
        aria-pressed={uppercase}
        onClick={() => setUppercase(!uppercase)}
      >
        ABC
      </button>
      {FRENCH_CHARS.map((c) => {
        const character = uppercase ? c.toUpperCase() : c;
        return (
          <button
            key={c}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onInsert(character)}
            aria-label={`${en ? "Insert" : "Insérer"} ${character}`}
          >
            {character}
          </button>
        );
      })}
    </div>
  );
}
