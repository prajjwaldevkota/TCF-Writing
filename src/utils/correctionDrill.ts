import type { SavedMistake } from "../types/aiEvaluation";
import type { WorkspaceStorage } from "./workspaceStorage";
import { LIFECYCLE_KEY, mistakeFingerprint, notebookLifecycle } from "./mistakeLifecycle";

const intervals = [1, 3, 7, 14];
const keyFor = (mistake: SavedMistake) => mistakeFingerprint({
  original_text: mistake.original_text, corrected_text: mistake.corrected_text,
});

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
    // Honour dates saved by the previous three-card drill until the next answer.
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

export function scheduleCorrection(store: WorkspaceStorage, mistake: SavedMistake, matched: boolean, now = Date.now()) {
  const state = notebookLifecycle(store).getMistakeLifecycle();
  const key = keyFor(mistake);
  const previous = state.drills[key];
  if (previous && previous.due > now) return previous.due;
  const streak = matched ? Math.min((previous?.streak ?? 0) + 1, intervals.length) : 0;
  const due = new Date(now);
  due.setDate(due.getDate() + intervals[Math.max(0, streak - 1)]);
  due.setHours(0, 0, 0, 0);
  state.drills[key] = { answeredAt: now, streak, due: due.getTime() };
  store.setItem(LIFECYCLE_KEY, JSON.stringify(state));
  return due.getTime();
}

export function matchesCorrection(attempt: string, target: string) {
  const normalize = (text: string) => text.normalize("NFC").trim().replace(/[’‘]/gu, "'").replace(/\s+/gu, " ");
  return normalize(attempt) === normalize(target);
}
