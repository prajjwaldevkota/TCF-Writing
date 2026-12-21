import { callProvider } from "./providerTransport.js";
import { recordUsage } from "./aiUsage.js";
import { CQL_MODEL, cqlKey, requestCql, unavailable } from "./cql.js";
import { fallbackModels } from "./geminiModels.js";
import { gradingAttemptMs } from "./geminiRequest.js";

export async function reviewTransport(
  request: Request, input: Record<string, unknown>, initial: string,
  stage: "grading" | "verification", deadline: number, single: boolean,
) {
  const key = cqlKey();
  const verifying = stage === "verification";
  const models = fallbackModels(initial).slice(0, verifying ? 2 : undefined);
  // A CQL-graded review can be checked there without re-entering a Gemini outage.
  if (key) models.splice(initial === CQL_MODEL ? 0 : 1, 0, CQL_MODEL);
  for (const [i, model] of models.entries()) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    if (model === CQL_MODEL && key) {
      try {
        const response = await requestCql(input, key, AbortSignal.timeout(Math.min(remaining, 120_000)));
        const text = await response.text();
        await recordUsage(model, "primary", stage, response.status, text);
        if (response.ok) return { model, response: new Response(text) };
      } catch {
        await recordUsage(model, "primary", stage, 0);
      }
      continue;
    }
    // Give the fallback time to run even when both Gemini keys time out.
    const timeoutMs = key && i === 0 ? Math.ceil(remaining / 2) : remaining;
    const response = await callProvider(request, {
      model, request: input, timeoutMs,
      ...(verifying ? { stage } : { attemptMs: gradingAttemptMs(model, single) }),
    });
    if (response.ok) return { model, response };
    if (key && unavailable(response.status) && !response.headers.has("X-TCF-Error")) continue;
    if (verifying) {
      if (response.status !== 503) break;
    } else if (response.headers.has("X-TCF-No-Retry") || ![404,429,502,503,504].includes(response.status)) {
      return { model, response };
    }
  }
  return null;
}
