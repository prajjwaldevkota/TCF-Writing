import { prepareReview } from "../server/reviewSubmission.js";
import { limitedBody } from "../server/requestBody.js";
import { reviewAccount } from "../server/reviewAuth.js";
import {
  UUID, hash, json, database, getJob, getJobStatus, publicJob, queueConfig,
  publishJob, attemptPlan, terminal,
  cacheFingerprint, cachedJob, cacheableResponse,
} from "../server/evaluationJobs.js";

export const config = { maxDuration: 300 };
export async function handler(request: Request): Promise<Response> {
  if (!["GET", "POST", "PATCH"].includes(request.method)) return json({ error: "method_not_allowed" }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  try {
    if (request.method === "GET") {
      const id = new URL(request.url).searchParams.get("id") || "";
      const token = request.headers.get("X-TCF-Job-Token") || "";
      if (!UUID.test(id) || !UUID.test(token)) return json({ error: "not_found" }, 404);
      const job = await getJobStatus(id);
      if (!job || job.token_hash !== hash(token)) return json({ error: "not_found" }, 404);
      return json(publicJob(job));
    }
    if (request.method === "PATCH") {
      const text = await limitedBody(request, 1024);
      if (text === null) return json({ error: "invalid_request" }, 400);
      let body;
      try { body = JSON.parse(text); } catch { return json({ error: "invalid_request" }, 400); }
      if (!UUID.test(body?.id) || !UUID.test(body?.token)) return json({ error: "not_found" }, 404);
      const job = await getJob(body.id);
      if (!job || job.token_hash !== hash(body.token)) return json({ error: "not_found" }, 404);
      // Only the holder of this completed job's capability can acknowledge
      // browser validation. Reading a cache hit never extends its lifetime.
      if (job.status === "completed" && job.cache_key && !job.cache_expires_at && cacheableResponse(job.response))
        await database(`evaluation_jobs?id=eq.${job.id}&status=eq.completed&cache_expires_at=is.null`, {
          method: "PATCH", body: JSON.stringify({ cache_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString() }),
        });
      return json({ ok: true });
    }
    if (process.env.EVALUATION_QUEUE_ENABLED !== "true")
      return json({ error: "queue_disabled" }, 409, { "X-TCF-Queue-Disabled": "1" });
    const account = await reviewAccount(request);
    if (account instanceof Response) return account;
    const userId = account.id;
    const text = await limitedBody(request, 200_000);
    if (text === null) return json({ error: "request_too_large" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "invalid_request" }, 400); }
    if (!body || !UUID.test(body.id) || !UUID.test(body.token) || body.request || body.model)
      return json({ error: "invalid_request" }, 400);
    const review = prepareReview(body.submission);
    if (!review) return json({ error: "invalid_submission" }, 400);
    const input = { model: review.model, submission: review.submission, combination: review.result.combination };
    let job = await getJob(body.id);
    // Older jobs included an optional provider preference in their identity.
    // Match that exact input on retries without letting it select a provider.
    const legacyInput = job?.input.submission as { useNova?: boolean } | undefined;
    const inputHash = hash(JSON.stringify(legacyInput?.useNova === true
      ? { ...review.submission, useNova: true } : review.submission));
    if (job && ((job.user_id && job.user_id !== userId) || job.token_hash !== hash(body.token) || job.input_hash !== inputHash))
      return json({ error: "job_conflict" }, 409);
    if (!job) {
      const scope = `user:${userId}`;
      const cacheKey = cacheFingerprint(review.model, review.request, review.rubricVersion);
      const cached = cacheKey && body.force !== true ? await cachedJob(scope, cacheKey) : undefined;
      if (!cached) {
        queueConfig();
        if (!attemptPlan(review.model).length) return json({ error: "missing_credentials" }, 503);
        if (!account.isAdmin) {
          const hourlyLimit = Math.max(1, Number(process.env.EVALUATION_HOURLY_LIMIT) || 30);
          const hourAgo = new Date(Date.now() - 3600_000).toISOString();
          const recent = await database<{ id: string }[]>(
            `evaluation_jobs?user_id=eq.${encodeURIComponent(userId)}&created_at=gte.${encodeURIComponent(hourAgo)}&select=id&limit=${hourlyLimit + 1}`,
          ).catch(() => []);
          if (Array.isArray(recent) && recent.length >= hourlyLimit) {
            return json({ error: "rate_limited" }, 429, { "Retry-After": "300" });
          }
        }
      }
      // Ignore a concurrent insert of the same id, then verify its capability
      // and input below. Never overwrite another job or reset running work.
      await database("evaluation_jobs?on_conflict=id", {
        method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({
          id: body.id, token_hash: hash(body.token), input_hash: inputHash, input, user_id: userId,
          ...(cacheKey ? { cache_key: cacheKey, cache_scope: scope } : {}),
          ...(cached ? { status: "completed", response: cached.response, model: cached.model,
            key_source: cached.key_source, cache_expires_at: cached.cache_expires_at } : {}),
        }),
      });
      job = await getJob(body.id);
      if (!job || (job.user_id && job.user_id !== userId) || job.token_hash !== hash(body.token) || job.input_hash !== inputHash)
        return json({ error: "job_conflict" }, 409);
    }
    if (!job.message_id && !terminal(job.status)) {
      const messageId = await publishJob(job.id, review.keys.length === 1);
      // Only metadata is patched: a fast worker may already have completed.
      await database(`evaluation_jobs?id=eq.${job.id}`, {
        method: "PATCH", body: JSON.stringify({ message_id: messageId }),
      });
    }
    return json(publicJob(job), terminal(job.status) ? 200 : 202);
  } catch {
    // Keep a saved-but-not-yet-published job resumable with the same id.
    return json({ error: "queue_unavailable", resumable: true }, 503);
  }
}
export default { fetch: handler };
