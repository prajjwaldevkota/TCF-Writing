import { createHash, createHmac } from "node:crypto";
import { limitedBody } from "../server/requestBody.js";
import { reviewAccount } from "../server/reviewAuth.js";

const VOICES: Record<string, { voiceId: string; languageCode: string }> = {
  Gabrielle: { voiceId: "Gabrielle", languageCode: "fr-CA" },
  Liam: { voiceId: "Liam", languageCode: "fr-CA" },
  Lea: { voiceId: "Lea", languageCode: "fr-FR" },
  Remi: { voiceId: "Remi", languageCode: "fr-FR" },
};

const MAX_CHARS = 2500;

const sha256 = (data: string) => createHash("sha256").update(data, "utf8").digest("hex");
const hmac = (key: Buffer | string, data: string) =>
  createHmac("sha256", key).update(data, "utf8").digest();

function signPollyRequest(
  region: string,
  accessKeyId: string,
  secretAccessKey: string,
  sessionToken: string | undefined,
  body: string,
) {
  const host = `polly.${region}.amazonaws.com`;
  const path = "/v1/speech";
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256(body);

  const headers: Record<string, string> = {
    "content-type": "application/json",
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (sessionToken) headers["x-amz-security-token"] = sessionToken;

  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalRequest = [
    "POST",
    path,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/polly/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "polly");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `https://${host}${path}`,
    headers: {
      "Content-Type": "application/json",
      "X-Amz-Date": amzDate,
      "X-Amz-Content-Sha256": payloadHash,
      ...(sessionToken ? { "X-Amz-Security-Token": sessionToken } : {}),
      Authorization: authorization,
    },
  };
}

export async function handler(request: Request): Promise<Response> {
  const noStore = { "Cache-Control": "no-store" };
  if (request.method !== "POST") {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers: noStore });
  }
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: noStore });
  }
  const account = await reviewAccount(request);
  if (account instanceof Response) return account;

  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const sessionToken = process.env.AWS_SESSION_TOKEN?.trim() || undefined;
  const region = (process.env.AWS_POLLY_REGION || process.env.AWS_REGION || "us-east-1").trim();
  if (!accessKeyId || !secretAccessKey) {
    return Response.json({ error: "polly_not_configured" }, { status: 503, headers: noStore });
  }

  const raw = await limitedBody(request, 8192);
  if (raw === null) {
    return Response.json({ error: "request_too_large" }, { status: 413, headers: noStore });
  }
  let parsed: { text?: unknown; voice?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400, headers: noStore });
  }
  const text = typeof parsed?.text === "string" ? parsed.text.trim() : "";
  if (!text || text.length > MAX_CHARS) {
    return Response.json({ error: "invalid_text" }, { status: 400, headers: noStore });
  }
  const voiceKey = typeof parsed?.voice === "string" && parsed.voice in VOICES ? parsed.voice : "Gabrielle";
  const voice = VOICES[voiceKey];

  const payload = JSON.stringify({
    Engine: "neural",
    LanguageCode: voice.languageCode,
    OutputFormat: "mp3",
    Text: text,
    TextType: "text",
    VoiceId: voice.voiceId,
  });

  try {
    const signed = signPollyRequest(region, accessKeyId, secretAccessKey, sessionToken, payload);
    const upstream = await fetch(signed.url, {
      method: "POST",
      headers: signed.headers,
      body: payload,
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok) {
      return Response.json(
        { error: "polly_failed", status: upstream.status },
        { status: upstream.status === 429 ? 429 : 502, headers: noStore },
      );
    }
    const audio = await upstream.arrayBuffer();
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=3600",
        "X-TCF-Voice": voice.voiceId,
      },
    });
  } catch {
    return Response.json({ error: "polly_unavailable" }, { status: 502, headers: noStore });
  }
}

export default { fetch: handler };
