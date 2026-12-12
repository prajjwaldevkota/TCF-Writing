type Schema = {
  type: string; nullable?: boolean; enum?: unknown[]; items?: Schema;
  required?: string[]; properties?: Record<string, Schema>;
};

function jsonSchema(schema: Schema): Record<string, unknown> {
  const type = schema.type.toLowerCase();
  return {
    type: schema.nullable ? [type, "null"] : type,
    ...(schema.enum && { enum: schema.nullable ? [...schema.enum, null] : schema.enum }),
    ...(schema.items && { items: jsonSchema(schema.items) }),
    ...(schema.required && { required: schema.required }),
    ...(schema.properties && { properties: Object.fromEntries(
      Object.entries(schema.properties).map(([key, field]) => [key, jsonSchema(field)]),
    ) }),
  };
}

function matchesSchema(value: unknown, schema: Schema): boolean {
  if (value === null) return schema.nullable === true;
  if (schema.enum && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case "OBJECT": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const fields = value as Record<string, unknown>;
      return (schema.required || []).every(key => Object.hasOwn(fields, key)) &&
        Object.entries(schema.properties || {}).every(([key, field]) => !Object.hasOwn(fields, key) || matchesSchema(fields[key], field));
    }
    case "ARRAY": return Array.isArray(value) && value.every(item => !schema.items || matchesSchema(item, schema.items));
    case "INTEGER": return Number.isInteger(value);
    case "STRING": return typeof value === "string";
    case "BOOLEAN": return typeof value === "boolean";
    default: return false;
  }
}

export function novaCredential() {
  return process.env.AWS_BEARER_TOKEN_BEDROCK?.trim() || process.env.aws_bearer_token_bedrock?.trim() || process.env.ERGO_AWS_KEY?.trim();
}

export async function requestNova(model: string, request: Record<string, unknown>, token: string, signal: AbortSignal) {
  const config = request.generationConfig as { responseSchema: Schema; temperature?: number };
  const system = request.systemInstruction as { parts: { text: string }[] };
  const contents = request.contents as { role: string; parts: { text: string }[] }[];
  const response = await fetch('https://bedrock-runtime.ca-central-1.amazonaws.com/model/' + encodeURIComponent(model) + '/converse', {
    method: "POST", headers: { Authorization: 'Bearer ' + token, "Content-Type": "application/json" }, signal,
    body: JSON.stringify({
      system: [{ text: system.parts.map(part => part.text).join("\n") +
        "\nYour entire response must be one JSON object conforming to this JSON Schema. " +
        "Use an empty string for inapplicable text fields. Use null for source_checks on tasks 1 and 2.\n" +
        JSON.stringify(jsonSchema(config.responseSchema)) }],
      messages: contents.map(message => ({ role: message.role, content: [
        ...message.parts, { text: "Return the requested JSON object only, starting with { and ending with }. Include all required fields." },
      ] })),
      inferenceConfig: { temperature: config.temperature ?? 0.1, maxTokens: 12000 },
    }),
  });
  if (!response.ok) return response;
  const result = await response.json();
  if (result.stopReason === "end_turn") {
    const text = result.output?.message?.content?.map((part: { text?: string }) => part.text ?? "").join("").trim();
    try {
      const value = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/gi, ""), (key, field) => {
        if (field === null && ["withholding_reason", "projection_withholding_reason", "model_answer"].includes(key)) return "";
        if (key === "source_checks" && field && typeof field === "object" && Object.values(field).every(item => item === null)) return null;
        return field;
      });
      if (matchesSchema(value, config.responseSchema)) {
        return Response.json({ usage: result.usage, candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(value) }] } }] });
      }
    } catch { /* An incomplete response advances to the Gemini fallback. */ }
  }
  return Response.json({ usage: result.usage, error: "invalid_nova_response" }, { status: 502 });
}
