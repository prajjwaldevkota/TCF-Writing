type Stage = "grading" | "verification";
function tokens(n: unknown): number | null {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function usageCounts(text: string) {
  let data;
  try { data = JSON.parse(text); } catch { /* Unreadable response still counts as a call. */ }
  const gemini = data?.usageMetadata;
  const nova = data?.usage;
  const input = tokens(gemini?.promptTokenCount ?? nova?.inputTokens);
  const output = tokens(gemini?.candidatesTokenCount ?? nova?.outputTokens);
  const thinking = tokens(gemini?.thoughtsTokenCount) ?? 0;
  // Cached prompt tokens are already included in Gemini's input count.
  const total = tokens(gemini?.totalTokenCount ?? nova?.totalTokens)
    ?? (input !== null && output !== null ? input + output + thinking : null);
  return { p_input: input ?? 0, p_output: output ?? 0, p_thinking: thinking, p_total: total };
}

// One observation per physical attempt, including fallbacks. Never send response text or credentials.
export async function recordUsage(model: string, key: string, stage: Stage, status: number, text = "") {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) return;
  try {
    const result = await fetch(url.replace(/\/$/, "") + "/rest/v1/rpc/record_ai_usage", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(800),
      headers: { "Content-Type": "application/json", apikey: secret, Authorization: "Bearer " + secret },
      body: JSON.stringify({ p_model: model, p_key: key, p_stage: stage, p_status: status, ...usageCounts(text) }),
    });
    if (!result.ok) console.warn("AI usage write failed", result.status);
  } catch { console.warn("AI usage write unavailable"); }
}
