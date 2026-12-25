import { supabase } from "../lib/supabase";
import { createLogRequestId } from "./errorLogging";
import { instructionFingerprint } from "../utils/reviewSubmission";
import type { ExamResult } from "../types/exam";

interface JobReference {
  id: string;
  token: string;
  fingerprint: string;
  submissionId?: string;
  pending: boolean;
  expiresAt: number;
  rubricVersion?: string;
  requestSignature?: string;
  failed?: boolean;
  legacyStatusOnly?: boolean;
}
interface JobStatus {
  attempts?: number;
  id: string;
  status: "queued" | "running" | "retrying" | "completed" | "failed";
  response: unknown;
  model: string;
  key_source: "primary" | "backup";
  error_code: string | null;
  cache_expires_at?: string | null;
}
const jobPrefix = (owner?: string) => "ecriture:job:" + encodeURIComponent(owner || "guest") + ":";
const referenceKey = (id: string | undefined, model: string, fingerprint: string, owner?: string) =>
  jobPrefix(owner) + encodeURIComponent(id || "anonymous") + ":" + model + ":" + fingerprint;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function read(key: string): JobReference | null {
  try {
    const ref = JSON.parse(localStorage.getItem(key) || "null");
    if (ref && !(ref.expiresAt > Date.now())) {
      localStorage.removeItem(key);
      return null;
    }
    return ref && uuid.test(ref.id) && uuid.test(ref.token) ? ref : null;
  } catch { return null; }
}
function pendingReference(submissionId?: string, owner?: string, legacyOnly = false): JobReference | null {
  if (!submissionId) return null;
  try {
    const prefix = jobPrefix(owner) + encodeURIComponent(submissionId) + ":";
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix) && (!legacyOnly || !key.startsWith(prefix + "server-v1:"))) {
        const ref = read(key);
        if (ref?.pending && ref.submissionId === submissionId) return ref;
      }
    }
  } catch { /* Storage may be unavailable. */ }
  return null;
}

export function hasPendingEvaluationJob(submissionId?: string, owner?: string): boolean {
  return !!pendingReference(submissionId, owner);
}

export function pendingEvaluationJobMatches(submissionId: string | undefined, model: string, fingerprint: string, owner?: string): boolean {
  const ref = read(referenceKey(submissionId, model, fingerprint, owner));
  return (!!ref?.pending && ref.submissionId === submissionId) ||
    (model === "server-v1" && !!pendingReference(submissionId, owner, true));
}
export async function queueEvaluation(input: {
  // Only requested jobs are created; page-open recovery checks the fingerprint first.
  owner?: string;
  result: ExamResult;
  model: string;
  request: Record<string, unknown>;
  fingerprint: string;
  language: "en" | "fr";
  rubricVersion?: string;
  force?: boolean;
}): Promise<{ job: { id: string; token: string }; payload: any; model: string; keySource: "primary" | "backup"; acceptCache: () => Promise<void>; rejectCache: () => void } | null> {
  const key = referenceKey(input.result.id, input.model, input.fingerprint, input.owner);
  const legacy = input.model === "server-v1" ? pendingReference(input.result.id, input.owner, true) : null;
  const previous = legacy ?? read(key);
  const requestSignature = await instructionFingerprint(JSON.stringify(input.request));
  const reusable = previous?.pending || (!input.force && !previous?.failed && previous?.rubricVersion === input.rubricVersion && previous?.requestSignature === requestSignature);
  const ref: JobReference = previous && reusable ? previous : {
    id: createLogRequestId(), token: createLogRequestId(), fingerprint: input.fingerprint,
    submissionId: input.result.id, pending: true, expiresAt: Date.now() + 7 * 86400_000,
    rubricVersion: input.rubricVersion, requestSignature,
  };
  if (legacy) ref.legacyStatusOnly = true;
  ref.pending = true;
  const save = () => { try { localStorage.setItem(key, JSON.stringify(ref)); } catch { /* Keep the in-memory capability. */ } };
  // Save the id before POST: a lost acknowledgement must never start another job.
  save();
  const en = input.language === "en";
  const interrupted = () => new Error(en
    ? "Your review request is saved in this browser. Reopen this submission to check its progress. Your writing is saved."
    : "Votre demande de correction est enregistrée dans ce navigateur. Rouvrez cette rédaction pour suivre son avancement. Votre texte est sauvegardé.");
  const readStatus = async (response: Response): Promise<JobStatus> => {
    if (!response.ok) throw interrupted();
    const value = await response.json();
    if (value?.id !== ref.id || !["queued", "running", "retrying", "completed", "failed"].includes(value.status)) throw interrupted();
    return value;
  };
  let auth: Record<string, string> = {};
  if (supabase) {
    // Session lookup must not hold the submit request open indefinitely.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const session = await Promise.race([
        supabase.auth.getSession(),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 3000); }),
      ]);
      if (input.owner && session?.data.session?.user.id !== input.owner) throw interrupted();
      const token = session?.data.session?.access_token;
      if (token) auth = { Authorization: `Bearer ${token}` };
    } finally { clearTimeout(timer); }
  }
  let response: Response;
  try {
    response = ref.legacyStatusOnly ? await fetch(`/api/evaluate?id=${ref.id}`, {
      headers: { "X-TCF-Job-Token": ref.token }, signal: AbortSignal.timeout(10_000), cache: "no-store",
    }) : await fetch("/api/evaluate", {
      method: "POST", headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({
        id: ref.id, token: ref.token, submission: input.request, force: input.force === true || previous?.failed === true,
      }), signal: AbortSignal.timeout(20_000),
    });
  } catch { throw interrupted(); }
  if (response.status === 409 && response.headers.get("X-TCF-Queue-Disabled") === "1") {
    if (previous?.pending) {
      // Disabling new jobs must not prevent collecting previously queued work.
      try {
        response = await fetch(`/api/evaluate?id=${ref.id}`, {
          headers: { "X-TCF-Job-Token": ref.token }, signal: AbortSignal.timeout(10_000), cache: "no-store",
        });
      } catch { throw interrupted(); }
    } else {
      try { localStorage.removeItem(key); } catch { /* Ignore blocked storage. */ }
      return null;
    }
  }
  if (response.status === 401) throw new Error(en
    ? "Please sign in again to request your review. Your writing is saved."
    : "Reconnectez-vous pour demander une correction. Votre texte est sauvegardé.");
  if (!response.ok) throw new Error(en
    ? "The background review service is unavailable. Your writing is saved; reopen this submission to try resuming the same job."
    : "Le service de correction en arrière-plan est indisponible. Votre texte est sauvegardé ; rouvrez cette rédaction pour reprendre la même demande.");
  let current = await readStatus(response);
  const notifyStatus = (status: string, attempts?: number) => {
    if (typeof window !== "undefined")
      window.dispatchEvent(new CustomEvent("tcf-review-queued", { detail: {
        submissionId: input.result.id, owner: input.owner,
        retryAttempt: status === "retrying" ? attempts || 1 : 0,
        stage: status === "queued" ? "queued" : "grading",
      } }));
  };
  notifyStatus(current.status, current.attempts);

  let wake: (() => void) | undefined;
  let completionNotified = false;
  // Authenticated owners receive Realtime notifications under RLS. Guests and
  // disconnected sockets use capability-protected short polling requests.
  const waitingForWorker = current.status !== "completed" && current.status !== "failed";
  const channel = waitingForWorker && auth.Authorization && supabase
    ? supabase.channel(`evaluation:${ref.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "evaluation_jobs", filter: `id=eq.${ref.id}` }, event => {
        notifyStatus(event.new.status, event.new.attempts);
        // Intermediate worker updates do not need another status request.
        if (["completed", "failed"].includes(event.new.status)) {
          completionNotified = true;
          wake?.();
        }
      })
      .subscribe()
    : null;
  try {
    // Stop actively watching after 30 minutes. The durable job keeps running;
    // the saved capability resumes it later without another provider request.
    const until = Date.now() + 30 * 60_000;
    let consecutiveReadFailures = 0;
    while (current.status !== "completed" && current.status !== "failed") {
      if (!completionNotified) {
        await new Promise<void>(resolve => {
          const done = () => { clearTimeout(timer); wake = undefined; resolve(); };
          // Status reads consume hosting/database requests, not Gemini calls.
          // Keep a slower watchdog even when Realtime is connected, in case
          // its completion notification is missed or the socket disconnects.
          const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
          const timer = setTimeout(done, hidden ? 120_000 : 30_000);
          wake = done;
        });
      }
      completionNotified = false;
      if (Date.now() > until) throw interrupted();
      let status: Response;
      try {
        status = await fetch(`/api/evaluate?id=${ref.id}`, {
          headers: { "X-TCF-Job-Token": ref.token }, signal: AbortSignal.timeout(10_000), cache: "no-store",
        });
      } catch {
        if (++consecutiveReadFailures >= 3) throw interrupted();
        continue;
      }
      if (status.status === 408 || status.status >= 500) {
        if (++consecutiveReadFailures >= 3) throw interrupted();
        continue;
      }
      current = await readStatus(status);
      notifyStatus(current.status, current.attempts);
      consecutiveReadFailures = 0;
    }
    ref.failed = current.status === "failed";
    ref.pending = !ref.failed;
    if (legacy) {
      // Retire only the recovered legacy capability, leaving other submissions alone.
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const oldKey = localStorage.key(i);
        if (oldKey && oldKey !== key && oldKey.startsWith(jobPrefix(input.owner)) && read(oldKey)?.id === ref.id) localStorage.removeItem(oldKey);
      }
    }
    save();
    if (current.status === "failed") throw new Error(en
      ? `The review could not finish (${current.error_code || "job_failed"}). Your writing is saved; you can request a new review.`
      : `La correction n’a pas abouti (${current.error_code || "job_failed"}). Votre texte est sauvegardé ; vous pouvez demander un nouveau bilan.`);
    return {
      job: { id: ref.id, token: ref.token }, payload: current.response, model: current.model, keySource: current.key_source,
      acceptCache: async () => {
        if (read(key)?.id === ref.id) {
          ref.pending = false;
          if (current.cache_expires_at) ref.expiresAt = Math.min(ref.expiresAt, Date.parse(current.cache_expires_at));
          save();
        }
        if (current.cache_expires_at) return;
        try {
          await fetch("/api/evaluate", { method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: ref.id, token: ref.token }), signal: AbortSignal.timeout(5000),
          });
        } catch { /* Cache acknowledgement must not fail a valid review. */ }
      },
      rejectCache: () => {
        if (read(key)?.id === ref.id) { ref.pending = false; ref.failed = true; save(); }
      },
    };
  } finally {
    if (channel) void supabase?.removeChannel(channel);
  }
}
