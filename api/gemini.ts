import { novaCredential, requestNova } from "../server/novaRequest.js";
import { NOVA_MODEL, MODEL_IDS } from "../server/geminiModels.js";
import { limitedBody } from "../server/requestBody.js";
import { prepareGeminiRequest, invalidGeminiKey } from "../server/geminiRequest.js";
import { reviewAccount } from "../server/reviewAuth.js";
import {
  persistErrorLog,
  requestId,
  contextFromRequest,
  errorType,
  providerCode,
  retrySeconds,
} from "../server/errorLogs.js";
import type { ErrorLogEntry } from "../src/types/errorLog.js";
/** All deployment credentials stay in this Vercel function. */
// Node.js permits waiting for the full provider response beyond Edge's 25s
// initial-response deadline. Keep room for two 120s attempts and diagnostics.
export const config = { maxDuration: 300 };
const allowedModels = new Set([NOVA_MODEL, ...MODEL_IDS]);
const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
export async function handler(request: Request): Promise<Response> {
  const id = requestId(request.headers.get("X-TCF-Request-ID"));
  const responseHeaders = { ...headers, "X-TCF-Request-ID": id };
  const jsonError = (message: string, status: number, extra = {}) =>
    new Response(JSON.stringify({ error: message }), {
      status,
      headers: { ...responseHeaders, ...extra },
    });
  const context = contextFromRequest(request);
  const log = (entry: Partial<ErrorLogEntry>) =>
    persistErrorLog({
      ...entry,
      request_id: id,
      source: "server",
      client_context: context,
    });
  if (request.method !== "POST") return jsonError("Method not allowed", 405);
  const account = await reviewAccount(request);
  if (account instanceof Response) return account;
  // Support the previous deployment variable while moving to an unprefixed secret.
  const primary =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.VITE_GEMINI_API_KEY?.trim();
  const backup =
    process.env.GEMINI_BACKUP_KEY?.trim() ||
    process.env.GEMINI_BACKUP_API_KEY?.trim();
  const keys = [
    ...(primary ? [{ value: primary, source: "primary" }] : []),
    ...(backup && backup !== primary
      ? [{ value: backup, source: "backup" }]
      : []),
  ];
  let body: any;
  try {
    const text = await limitedBody(request, 200_000);
    if (text === null) return jsonError("Request too large.", 413);
    body = JSON.parse(text);
  } catch {
    await log({ stage: "request", code: "invalid_request", http_status: 400 });
    return jsonError("Invalid JSON request.", 400);
  }
  if (
    !body ||
    !allowedModels.has(body.model) ||
    !Array.isArray(body.request?.contents)
  ) {
    await log({ stage: "request", code: "invalid_request", http_status: 400 });
    return jsonError("Invalid Gemini request.", 400);
  }
  if (body.model === NOVA_MODEL) {
    const token = novaCredential();
    if (token) {
      try {
        const timeout = Number.isSafeInteger(body.timeoutMs) ? Math.max(1, Math.min(body.timeoutMs, 90_000)) : 90_000;
        const response = await requestNova(NOVA_MODEL, body.request, token, AbortSignal.timeout(timeout));
        if (response.ok) return new Response(response.body, { headers: { ...responseHeaders, "X-TCF-Key-Source": "primary" } });
        await log({ stage: "provider_http", code: "http_error", model: NOVA_MODEL, http_status: response.status });
      } catch (error) {
        await log({ stage: "provider_network", code: "network_error", model: NOVA_MODEL, error_type: errorType(error) });
      }
    }
    return jsonError("Nova grading unavailable.", 503, { "X-TCF-Error-Source": "provider", "X-TCF-Model-Unavailable": "1" });
  }
  if (!keys.length) {
    await log({
      stage: "configuration",
      code: "missing_credentials",
      http_status: 503,
    });
    return jsonError(
      "The deployment's Gemini credentials are not configured.",
      503,
      {
        "X-TCF-Error": "server_not_configured",
        "X-TCF-No-Retry": "1",
      },
    );
  }
  // New clients share one remaining budget across model/key attempts.
  const timeoutMs = Number.isSafeInteger(body.timeoutMs)
    ? Math.max(1, Math.min(120_000, body.timeoutMs)) : 120_000;
  const deadline = body.timeoutMs === undefined ? Infinity : Date.now() + timeoutMs;
  const hydrogen = body.model === "gemini-4-hydrogen";
  const perKeyMs = Number.isSafeInteger(body.attemptMs)
    ? Math.max(1, Math.min(timeoutMs, body.attemptMs)) : timeoutMs;
  let modelUnavailable = false;
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    const started = Date.now();
    const hasBackup = hydrogen && index + 1 < keys.length;
    const remaining = deadline - started;
    // Reserve time for the backup even when verification has a short shared budget.
    const attemptMs = Math.min(perKeyMs, hasBackup ? Math.ceil(remaining / 2) : remaining);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(body.model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key.value,
          },
          body: JSON.stringify(prepareGeminiRequest(body.model, body.request)),
          signal: AbortSignal.timeout(Math.max(1, attemptMs)),
        },
      );
      const text = await response.text();
      if (response.ok)
        return new Response(text, {
          status: 200,
          headers: { ...responseHeaders, "X-TCF-Key-Source": key.source },
        });
      await log({
        stage: "provider_http",
        code: "http_error",
        model: body.model,
        key_source: key.source as "primary" | "backup",
        attempt: index + 1,
        http_status: response.status,
        duration_ms: Date.now() - started,
        retry_after_seconds: retrySeconds(response.headers.get("Retry-After")),
        provider_code: providerCode(text),
      });
      if ([404, 429, 502, 503, 504].includes(response.status)) modelUnavailable = true;
      // Hydrogen gets its backup attempt before any model fallback.
      if (
        (hasBackup && ([502, 503, 504].includes(response.status) || invalidGeminiKey(response.status, text))) ||
        (index + 1 < keys.length && [401, 403, 404, 429, 500].includes(response.status))
      )
        continue;
      // Provider diagnostics can contain credentials; relay only a status.
      return jsonError(`Gemini: HTTP ${response.status}`, response.status, {
        "X-TCF-Error-Source": "provider",
        ...(response.headers.get("Retry-After")
          ? { "Retry-After": response.headers.get("Retry-After")! }
          : {}),
        ...(modelUnavailable ? { "X-TCF-Model-Unavailable": "1" } : {}),
      });
    } catch (error) {
      const type = errorType(error);
      await log({
        stage: "provider_network",
        code:
          type === "TimeoutError" || type === "AbortError"
            ? "timeout"
            : "network_error",
        model: body.model,
        key_source: key.source as "primary" | "backup",
        attempt: index + 1,
        duration_ms: Date.now() - started,
        error_type: type,
      });
      if (hasBackup && Date.now() < deadline) continue;
      if (type === "TimeoutError" || type === "AbortError")
        return jsonError("Gemini provider deadline exceeded.", 504, {
          "X-TCF-Error-Source": "provider",
          "X-TCF-Model-Unavailable": "1",
        });
      return jsonError(
        "Gemini request could not finish.",
        502,
        { "X-TCF-No-Retry": "1" },
      );
    }
  }
  return jsonError("Gemini request failed.", 502);
}

// Node's Web Standard entry point preserves the Request/Response contract.
export default { fetch: handler };
