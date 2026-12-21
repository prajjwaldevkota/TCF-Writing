// Only server-built grading and verification requests reach this adapter.
import { CQL_MODEL } from "./geminiModels.js";
export { CQL_MODEL };
export const cqlKey = () => process.env.CQL_KEY?.trim();
export const unavailable = (status: number) => [0, 404, 429, 500, 502, 503, 504].includes(status);

// Translate only the schema subset used by evaluationSchema and correctionVerification.
type Schema = { type: string; properties?: Record<string, Schema>; items?: Schema; enum?: string[]; nullable?: boolean };
function jsonSchema(schema: Schema): Record<string, unknown> {
  const type = schema.type.toLowerCase();
  const value = {
    type,
    ...(schema.enum && { enum: schema.enum }),
    ...(schema.items && { items: jsonSchema(schema.items) }),
    ...(schema.properties && {
      properties: Object.fromEntries(Object.entries(schema.properties).map(([name, child]) => [name, jsonSchema(child)])),
      required: Object.keys(schema.properties), additionalProperties: false,
    }),
  };
  return schema.nullable ? { anyOf: [value, { type: "null" }] } : value;
}

export async function requestCql(request: Record<string, unknown>, key: string, signal: AbortSignal) {
  const { systemInstruction, contents, generationConfig } = request as {
    systemInstruction: { parts: { text: string }[] };
    contents: { parts: { text: string }[] }[];
    generationConfig: { responseSchema: Schema; temperature: number };
  };
  const schema = jsonSchema(generationConfig.responseSchema);
  const response = await fetch("https://api.cql.ca/v1/chat/completions", {
    method: "POST", signal, redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({
      model: CQL_MODEL, stream: false, temperature: generationConfig.temperature,
      response_format: { type: "json_schema", json_schema: { name: "writing_review", strict: true, schema } },
      messages: [
        { role: "system", content: systemInstruction.parts[0].text },
        { role: "user", content: contents[0].parts[0].text },
      ],
    }),
  });
  // Never forward provider error bodies or hidden reasoning.
  if (!response.ok) return new Response(null, { status: response.status });
  const data = await response.json();
  const choice = data?.choices?.[0];
  const usage = data?.usage;
  const reasoning = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
  const usageMetadata = usage && {
    promptTokenCount: usage.prompt_tokens, candidatesTokenCount: usage.completion_tokens - reasoning,
    thoughtsTokenCount: reasoning, totalTokenCount: usage.total_tokens,
  };
  if (choice?.finish_reason === "content_filter" || choice?.message?.refusal)
    return Response.json({ promptFeedback: { blockReason: "SAFETY" }, usageMetadata });
  const text = choice?.message?.content;
  if (choice?.finish_reason !== "stop" || typeof text !== "string")
    return Response.json({ usageMetadata }, { status: 502 });
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error();
  } catch {
    return Response.json({ usageMetadata }, { status: 502 });
  }
  return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata });
}
