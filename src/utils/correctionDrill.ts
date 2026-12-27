import type { SavedMistake } from "../types/aiEvaluation";
import type { WorkspaceStorage } from "./workspaceStorage";
import { LIFECYCLE_KEY, mistakeFingerprint, notebookLifecycle } from "./mistakeLifecycle";

const intervals = [1, 3, 7, 14];
const keyFor = (mistake: SavedMistake) => mistakeFingerprint({
  original_text: mistake.original_text, corrected_text: mistake.corrected_text,
});

export type DiffToken = { text: string; kind: "same" | "removed" | "added" };
export type AttemptVerdict = {
  status: "correct" | "almost" | "different";
  reason?: "exact" | "normalized" | "in_sentence" | "accents_only";
  diff: DiffToken[];
};

export function correctionQueue(mistakes: SavedMistake[], store: WorkspaceStorage, now = Date.now()) {
  const { drills } = notebookLifecycle(store).getMistakeLifecycle();
  const unique = new Map<string, { mistake: SavedMistake; count: number; due: number; missed: boolean }>();
  for (const mistake of mistakes) {
    if (!mistake.original_text?.trim() || !mistake.corrected_text?.trim()) continue;
    const key = keyFor(mistake);
    const existing = unique.get(key);
    if (existing) {
      existing.count++;
      if (mistake.timestamp > existing.mistake.timestamp) existing.mistake = mistake;
      continue;
    }
    const due = drills[key]?.due ?? (Number(store.getItem("tcf_drill_due:" + key)) || 0);
    unique.set(key, { mistake, count: 1, due, missed: drills[key]?.streak === 0 });
  }
  const all = [...unique.values()];
  const ready = all.filter(item => item.due <= now).sort((a, b) =>
    Number(Boolean(b.due)) - Number(Boolean(a.due)) ||
    Number(b.missed) - Number(a.missed) || a.due - b.due ||
    b.count - a.count || b.mistake.timestamp - a.mistake.timestamp);
  const next = all.reduce((date, item) => item.due > now ? Math.min(date, item.due) : date, Infinity);
  return {
    cards: ready.slice(0, 3).map(item => item.mistake),
    total: ready.length,
    reviews: ready.filter(item => item.due).length,
    next: Number.isFinite(next) ? next : null,
  };
}

export function scheduleCorrection(
  store: WorkspaceStorage,
  mistake: SavedMistake,
  matched: boolean,
  now = Date.now(),
  force = false,
) {
  const state = notebookLifecycle(store).getMistakeLifecycle();
  const key = keyFor(mistake);
  const previous = state.drills[key];
  if (!force && previous && previous.due > now) return previous.due;
  const baseStreak = force ? (previous?.streak ?? 0) : (previous?.streak ?? 0);
  const streak = matched ? Math.min(baseStreak + 1, intervals.length) : 0;
  const due = new Date(now);
  due.setDate(due.getDate() + intervals[Math.max(0, streak - 1)]);
  due.setHours(0, 0, 0, 0);
  state.drills[key] = { answeredAt: now, streak, due: due.getTime() };
  store.setItem(LIFECYCLE_KEY, JSON.stringify(state));
  return due.getTime();
}

function strictNormalize(text: string): string {
  return text.normalize("NFC").trim().replace(/[’‘]/gu, "'").replace(/\s+/gu, " ");
}

function softNormalize(text: string): string {
  return strictNormalize(text)
    .toLowerCase()
    .replace(/[«»“”]/gu, '"')
    .replace(/\s+([:;?!.,])/gu, "$1")
    .replace(/^[.,;:!?…"«»()\[\]\s]+|[.,;:!?…"«»()\[\]\s]+$/gu, "")
    .replace(/\s+/gu, " ");
}

function stripAccents(text: string): string {
  return softNormalize(text).normalize("NFD").replace(/[\u0300-\u036f]/gu, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Word-level LCS diff between the learner's attempt and the saved correction. */
export function wordDiff(attempt: string, target: string): DiffToken[] {
  const a = strictNormalize(attempt).split(/\s+/).filter(Boolean);
  const b = strictNormalize(target).split(/\s+/).filter(Boolean);
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = softNormalize(a[i]) === softNormalize(b[j])
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffToken[] = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (softNormalize(a[i]) === softNormalize(b[j])) {
      out.push({ text: b[j], kind: "same" });
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ text: a[i], kind: "removed" });
      i++;
    } else {
      out.push({ text: b[j], kind: "added" });
      j++;
    }
  }
  while (i < m) out.push({ text: a[i++], kind: "removed" });
  while (j < n) out.push({ text: b[j++], kind: "added" });
  return out;
}

export function evaluateAttempt(attempt: string, target: string, original?: string): AttemptVerdict {
  const cleanAttempt = strictNormalize(attempt);
  const cleanTarget = strictNormalize(target);
  if (!cleanAttempt || !cleanTarget) {
    return { status: "different", diff: wordDiff(attempt, target) };
  }
  if (cleanAttempt === cleanTarget) {
    return { status: "correct", reason: "exact", diff: [{ text: cleanTarget, kind: "same" }] };
  }
  const softA = softNormalize(cleanAttempt);
  const softT = softNormalize(cleanTarget);
  if (softA === softT) {
    return { status: "correct", reason: "normalized", diff: [{ text: cleanTarget, kind: "same" }] };
  }
  // If the learner rewrote the full sentence containing the exact fix (and removed the faulty phrase), accept it.
  if (softA.length > softT.length && softT.length >= 2) {
    const boundary = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(softT)}(?:$|[^\\p{L}\\p{N}])`, "u");
    const softOrig = original ? softNormalize(original) : "";
    const stillHasError = softOrig && softOrig !== softT && !softT.includes(softOrig) &&
      new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(softOrig)}(?:$|[^\\p{L}\\p{N}])`, "u").test(softA);
    if (boundary.test(softA) && !stillHasError) {
      return { status: "correct", reason: "in_sentence", diff: [{ text: cleanTarget, kind: "same" }] };
    }
  }
  if (stripAccents(cleanAttempt) === stripAccents(cleanTarget)) {
    return { status: "almost", reason: "accents_only", diff: wordDiff(cleanAttempt, cleanTarget) };
  }
  return { status: "different", diff: wordDiff(cleanAttempt, cleanTarget) };
}

export function matchesCorrection(attempt: string, target: string, original?: string): boolean {
  return evaluateAttempt(attempt, target, original).status === "correct";
}
