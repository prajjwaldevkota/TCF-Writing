// The grading schema names the tasks actually under review, including for resumed jobs.
export function isSingleTaskReview(request: Record<string, unknown>): boolean {
  const config = request.generationConfig as {
    responseSchema?: { properties?: { tasks?: { properties?: Record<string, unknown> } } };
  } | undefined;
  return Object.keys(config?.responseSchema?.properties?.tasks?.properties ?? {}).length === 1;
}

export function usesHighThinking(model: string) {
  return model === "gemini-helium" || model === "gemini-4-hydrogen";
}

export function gradingAttemptMs(model: string, singleTask: boolean) {
  if (!singleTask) return 120_000;
  return usesHighThinking(model) ? 55_000 : 90_000;
}
export const singleTaskGradingMs = 150_000;
export const verificationMs = 120_000;

export function prepareGeminiRequest(model: string, request: Record<string, unknown>) {
  if (!usesHighThinking(model)) return request;
  const config = request.generationConfig;
  return {
    ...request,
    generationConfig: {
      ...(config && typeof config === "object" ? config : {}),
      // HIGH did not finish within 240s in live tests; LOW grades in ~10s.
      thinkingConfig: { thinkingLevel: "LOW" },
    },
  };
}

export function invalidGeminiKey(status: number, responseBody: string): boolean {
  if (status !== 400) return false;
  try {
    const error = JSON.parse(responseBody)?.error;
    return Array.isArray(error?.details) && error.details.some(
      (detail: { reason?: string } | null) => detail?.reason === "API_KEY_INVALID"
    );
  } catch {
    return false;
  }
}
