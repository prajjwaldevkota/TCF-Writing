import type { CefrLevel } from '../types/aiEvaluation';
/**
 * Official TCF Canada EE (Expression Écrite / Writing) Score Conversion
 * Source: France Éducation international & IRCC
 */
export function mapScoreToTcfCanadaLevels(score: number): {
  cefr: CefrLevel;
  clb: string;
} {
  const rounded = Math.round(Math.max(0, Math.min(20, score)));
  if (rounded >= 18) return { cefr: "C2", clb: "CLB 10" };
  if (rounded >= 16) return { cefr: "C1", clb: "CLB 10" };
  if (rounded >= 14) return { cefr: "C1", clb: "CLB 9" };
  if (rounded >= 12) return { cefr: "B2", clb: "CLB 8" };
  if (rounded >= 10) return { cefr: "B2", clb: "CLB 7" }; // Benchmark for Express Entry bonus points
  if (rounded >= 7) return { cefr: "B1", clb: "CLB 6" };
  if (rounded === 6) return { cefr: "B1", clb: "CLB 5" };
  if (rounded >= 4) return { cefr: "A2", clb: "CLB 4" };
  return { cefr: "A1", clb: "< CLB 4" };
}

