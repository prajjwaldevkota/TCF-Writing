import { recordUsage } from "../server/aiUsage.js";
import { prepareReview } from "../server/reviewSubmission.js";
import { allowsNovaFallback, MODEL_IDS, NOVA_MODEL } from "../server/geminiModels.js";
import { novaCredential, requestNova } from "../server/novaRequest.js";
import { invalidGeminiKey, prepareGeminiRequest, isSingleTaskReview, gradingAttemptMs, singleTaskGradingMs } from "../server/geminiRequest.js";
import { randomUUID } from "node:crypto";
import {
  UUID, json, database, getJob, terminal, workerAuthorized, attemptPlan,
  type EvaluationJob,
  cacheableResponse, gradingOutput,
} from "../server/evaluationJobs.js";
import { persistErrorLog, errorType, providerCode, retrySeconds } from "../server/errorLogs.js";

export const config = { maxDuration: 300 };
export async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!workerAuthorized(request)) return json({ error: "unauthorized" }, 401);
  try {
    const failedId = new URL(request.url).searchParams.get("failed");
    if (failedId) {
      if (!UUID.test(failedId)) return json({ error: "invalid_request" }, 400);
      const text = await request.text();
      if (text.length > 16_384) return json({ error: "invalid_request" }, 400);
      let callback;
      try { callback = JSON.parse(text); } catch { return json({ error: "invalid_request" }, 400); }
      if (!/^[a-zA-Z0-9_-]{1,200}$/.test(callback?.sourceMessageId || "")) return json({ error: "invalid_request" }, 400);
      // QStash invokes this after delivery exhaustion; preserve successful work.
      // A stale callback from an earlier publish must not cancel a new delivery.
      await database(`evaluation_jobs?id=eq.${failedId}&status=in.(queued,running,retrying)&or=(message_id.eq.${callback.sourceMessageId},message_id.is.null)`, {
        method: "PATCH", body: JSON.stringify({ status: "failed", error_code: "delivery_exhausted", lease_token: null, lease_until: null,
          dead_letter_id: typeof callback.dlqId === "string" ? callback.dlqId.slice(0, 200) : null }),
      });
      return json({ ok: true });
    }
    const text = await request.text();
    if (text.length > 1024) return json({ error: "invalid_request" }, 400);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "invalid_request" }, 400); }
    if (!UUID.test(body?.id)) return json({ error: "invalid_request" }, 400);
    const id = body.id as string;
    const lease = randomUUID();
    const claimed = await database<EvaluationJob[]>("rpc/claim_evaluation_job", {
      method: "POST", body: JSON.stringify({ job_id: id, claim_token: lease }),
    });
    const job = claimed[0];
    if (!job) {
      const current = await getJob(id);
      if (!current || terminal(current.status)) return json({ ok: true });
      return json({ error: "job_busy" }, 503, { "Retry-After": "30" });
    }
    const update = async (changes: Record<string, unknown>) => {
      const rows = await database<EvaluationJob[]>(`evaluation_jobs?id=eq.${id}&lease_token=eq.${lease}`, {
        method: "PATCH", body: JSON.stringify({ ...changes, lease_token: null, lease_until: null }),
      });
      if (!rows.length) throw new Error("lease_lost");
    };
    // Jobs created before the admin toggle have no recorded opt-in.
    const submission = job.input.submission as { useNova?: boolean; practiceTasks?: string[] } | null;
    const legacyNova = job.input.model === NOVA_MODEL && !submission?.useNova;
    const plan = attemptPlan(legacyNova ? MODEL_IDS[0] : job.input.model);
    // The queue stores the server-authorized opt-in and the previous provider result.
    // Keep the Gemini cursor in place during a Nova fallback so a failure resumes Gemini.
    const gemini = plan[job.next_step];
    const previousStatus = job.error_code === "timeout" ? 504 : Number(job.error_code?.replace("provider_http_", ""));
    const fallbackToken = submission?.useNova && submission.practiceTasks?.length === 1 &&
      gemini?.model !== job.model && allowsNovaFallback(job.model, previousStatus) && novaCredential();
    const attempt = fallbackToken ? { model: NOVA_MODEL, source: "primary", value: fallbackToken } : gemini;
    if (!attempt || job.attempts > 8) {
      await update({ status: "failed", error_code: attempt ? "attempts_exhausted" : "models_exhausted" });
      return json({ ok: true });
    }
    const started = Date.now();
    const gradingRequest = job.input.request ?? prepareReview(job.input.submission, job.input.combination)?.request;
    if (!gradingRequest) {
      await update({ status: "failed", error_code: "invalid_submission" });
      return json({ ok: true });
    }
    const single = isSingleTaskReview(gradingRequest);
    const deadline = single ? Date.parse(job.created_at) + singleTaskGradingMs : Infinity;
    const remaining = deadline - started;
    if (remaining <= 0) {
      await update({ status: "failed", error_code: "timeout" });
      return json({ ok: true });
    }
    let payload: unknown;
    let status = 0;
    let code = "network_error";
    let type: ReturnType<typeof errorType> = null;
    let retryAfter: number | null = null;
    let provider: string | null = null;
    let invalidKey = false;
    try {
      // Exactly one provider request per invocation; QStash owns retries/backoff.
      const signal = AbortSignal.timeout(Math.min(remaining, attempt.model === NOVA_MODEL ? 90_000 : gradingAttemptMs(attempt.model, single)));
      const response = attempt.model === NOVA_MODEL
        ? await requestNova(attempt.model, gradingRequest, attempt.value, signal)
        : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${attempt.model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": attempt.value },
        body: JSON.stringify(prepareGeminiRequest(attempt.model, gradingRequest)), signal,
      });
      status = response.status;
      const text = await response.text();
      await recordUsage(attempt.model, attempt.source, "grading", status, text);
      if (response.ok) {
        try { payload = JSON.parse(text); } catch { code = "invalid_json"; }
        if (!payload || typeof payload !== "object") code = "invalid_json";
      } else {
        code = "http_error";
        retryAfter = retrySeconds(response.headers.get("Retry-After"));
        provider = providerCode(text);
        invalidKey = invalidGeminiKey(status, text);
      }
    } catch (error) {
      await recordUsage(attempt.model, attempt.source, "grading", 0);
      type = errorType(error);
      code = type === "TimeoutError" || type === "AbortError" ? "timeout" : "network_error";
    }
    if (payload && typeof payload === "object") {
      await update({ status: "completed", response: job.input.request ? payload : gradingOutput(payload), model: attempt.model, key_source: attempt.source, error_code: null,
        cache_key: !fallbackToken && cacheableResponse(payload) ? job.cache_key || null : null,
        // The browser must accept the evidence-validated assessment before
        // this completed provider response becomes a reusable cache entry.
        cache_expires_at: null,
      });
      return json({ ok: true });
    }
    await persistErrorLog({
      request_id: id, source: "server", stage: status ? "provider_http" : "provider_network",
      code: code as "http_error" | "timeout" | "network_error" | "invalid_json",
      model: attempt.model, key_source: attempt.source as "primary" | "backup",
      attempt: attempt.source === "backup" ? 2 : 1, http_status: status || null,
      duration_ms: Date.now() - started, error_type: type, provider_code: provider,
      retry_after_seconds: retryAfter,
    });
    // Receiving HTTP headers is not a completed response. A deadline/network
    // failure while reading a 200 response body still needs queue fallback.
    let next = fallbackToken ? job.next_step : job.next_step + 1;
    const hydrogenBackupNext = attempt.model === "gemini-4-hydrogen" && plan[next]?.model === attempt.model;
    const retryable = attempt.model === NOVA_MODEL || (invalidKey && hydrogenBackupNext) || code === "timeout" || code === "network_error" ||
      (code === "http_error" && [401, 403, 404, 429, 500, 502, 503, 504].includes(status));
    if (attempt.model !== "gemini-4-hydrogen" && (code === "timeout" || [502, 503, 504].includes(status)))
      while (plan[next]?.model === attempt.model) next++;
    // A primary key quota delay does not apply to a distinct backup credential.
    if (attempt.model === NOVA_MODEL || (status === 429 && hydrogenBackupNext) ||
        (submission?.useNova && single && allowsNovaFallback(attempt.model, status) && novaCredential()))
      retryAfter = null;
    const nextDelivery = Date.now() + (retryAfter ?? 2) * 1000;
    const exhausted = nextDelivery >= deadline || !retryable || next >= plan.length || job.attempts >= 8;
    await update({ status: exhausted ? "failed" : "retrying", next_step: next,
      error_code: code === "http_error" ? `provider_http_${status}` : code,
      model: attempt.model, key_source: attempt.source,
    });
    return exhausted ? json({ ok: true }) : json({ error: "retry_pending" }, 503,
      retryAfter ? { "Retry-After": String(Math.min(retryAfter, 3600)) } : {});
  } catch {
    // A storage failure must not acknowledge delivery or expose raw diagnostics.
    return json({ error: "worker_unavailable" }, 503);
  }
}
export default { fetch: handler };
