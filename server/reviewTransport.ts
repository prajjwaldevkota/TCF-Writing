import { callProvider } from "./providerTransport.js";
import { fallbackModels } from "./geminiModels.js";
import { gradingAttemptMs, verificationAttemptMs } from "./geminiRequest.js";

export async function reviewTransport(
  request: Request, input: Record<string, unknown>, initial: string,
  stage: "grading" | "verification", deadline: number, single: boolean,
) {
  const verifying = stage === "verification";
  const models = fallbackModels(initial);
  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const response = await callProvider(request, {
      model, request: input, timeoutMs: remaining,
      attemptMs: verifying ? verificationAttemptMs(model, single) : gradingAttemptMs(model, single),
      ...(verifying ? { stage } : {}),
    });
    if (response.ok) return { model, response };
    if (response.headers.has("X-TCF-No-Retry") || ![404, 429, 502, 503, 504].includes(response.status)) {
      return verifying ? null : { model, response };
    }
  }
  return null;
}
