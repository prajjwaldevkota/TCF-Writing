/**
 * Robustly sanitizes and parses JSON returned by AI models.
 * Fixes common LLM JSON formatting issues:
 * 1. Markdown code block wrappers (```json ... ```)
 * 2. Bad escape characters like \' (single quotes must NEVER be escaped in JSON RFC 8259)
 * 3. Stray backslashes followed by spaces, accents, or non-escape characters (e.g. \ , \(, \+, etc.)
 * 4. Trailing commas before closing braces/brackets
 * 5. Unescaped raw newlines or control characters inside string literals
 * 6. Extraneous text/preamble before or after the JSON payload
 */
export function safeParseGeminiJson(rawText: string): any {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error("Réponse vide reçue de l’IA.");
  }

  // Valid object responses need no scanning or repair.
  if (rawText.trimStart().startsWith("{")) {
    try { return JSON.parse(rawText); } catch { /* Try the recovery path below. */ }
  }
  let cleaned = rawText.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // Find the end of the first complete object, respecting strings and escapes.
  // lastIndexOf('}') incorrectly includes trailing braces or a second JSON value.
  const firstBrace = cleaned.indexOf('{');
  if (firstBrace !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = firstBrace; i < cleaned.length; i++) {
      const char = cleaned[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
      } else if (char === '"') inString = true;
      else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) {
        // Never silently choose between multiple competing assessments.
        if (/[{\[]/.test(cleaned.slice(i + 1))) {
          throw new Error('Plusieurs objets JSON dans la réponse IA. Veuillez relancer l’évaluation.');
        }
        cleaned = cleaned.slice(firstBrace, i + 1);
        break;
      }
    }
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    // Repair malformed syntax without treating punctuation inside feedback as JSON.
    let repaired = '';
    let quoted = false;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (quoted && ch === '\\') {
        const next = cleaned[i + 1];
        if (next && '"\\/bfnrtu'.includes(next)) {
          repaired += ch + next;
          i++;
        }
        continue;
      }
      if (ch === '"') quoted = !quoted;
      if (!quoted && ch === ',') {
        let next = i + 1;
        while (next < cleaned.length && /\s/.test(cleaned[next])) next++;
        if (cleaned[next] === '}' || cleaned[next] === ']') continue;
      }
      repaired += quoted && ch < ' ' ? JSON.stringify(ch).slice(1, -1) : ch;
    }
    try {
      return JSON.parse(repaired);
    } catch {
      throw new Error("Erreur de format JSON dans la réponse IA. Veuillez relancer l'évaluation.");
    }
  }
}
