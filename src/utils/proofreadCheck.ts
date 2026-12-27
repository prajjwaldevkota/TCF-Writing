import type { TaskKey } from "../types/exam";
import { countFrenchWords } from "./wordCount";

const BASIC_WORDS = ["très", "faire", "chose", "choses", "aussi", "mais", "beaucoup", "problème"];

/** Fast, local pre-submission checks to catch common exam-day slips. */
export function proofreadDraft(key: TaskKey, text: string, en: boolean): string[] {
  const trimmed = text.trim();
  const words = countFrenchWords(trimmed);
  if (words < 15) return [];
  const findings: string[] = [];

  // 1. Mixed tu/vous in Task 1 (major sociolinguistic slip)
  if (key === "task1") {
    const hasTu = /\b(tu|t'|t’|ton|ta|tes|toi)\b/iu.test(trimmed);
    const hasVous = /\b(vous|votre|vos)\b/iu.test(trimmed);
    if (hasTu && hasVous) {
      findings.push(
        en
          ? "Mixed « tu » and « vous » detected — check that you use one consistent register for your recipient."
          : "Mélange de « tu » et « vous » détecté — gardez un seul registre cohérent pour votre destinataire.",
      );
    }
  }

  // 2. Repeated basic filler words (4+ times)
  const lower = trimmed.toLowerCase();
  const repeated: string[] = [];
  for (const word of BASIC_WORDS) {
    const count = (lower.match(new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, "gu")) || []).length;
    if (count >= 4) repeated.push(`« ${word} » (${count}×)`);
  }
  const parceQueCount = (lower.match(/parce\s+qu[e'’]/gu) || []).length;
  if (parceQueCount >= 4) repeated.push(`« parce que » (${parceQueCount}×)`);
  if (repeated.length > 0) {
    findings.push(
      en
        ? `Repeated basic wording: ${repeated.slice(0, 3).join(", ")} — swap a couple for stronger B2 synonyms.`
        : `Mots simples répétés : ${repeated.slice(0, 3).join(", ")} — variez-en quelques-uns pour viser B2.`,
    );
  }

  // 3. Task 3 single-paragraph block
  if (key === "task3" && words >= 80 && !/\n\s*\n/.test(trimmed)) {
    findings.push(
      en
        ? "Task 3 is one single block — separate Part 1 (synthesis) and Part 2 (your opinion) with a blank line."
        : "La tâche 3 est en un seul bloc — séparez la synthèse et votre avis par un saut de ligne.",
    );
  }

  // 4. Missing closing punctuation
  if (!/[.!?…»"]$/.test(trimmed)) {
    findings.push(
      en
        ? "Check your final sentence — it appears to be missing closing punctuation."
        : "Vérifiez votre dernière phrase — la ponctuation finale semble manquer.",
    );
  }

  return findings;
}
