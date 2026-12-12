import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = ts.transpileModule(readFileSync("src/utils/questionCatalog.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/^import catalogUrl .*;/m, 'const catalogUrl = "/questions.json";');
const { loadQuestionCatalog } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const original = globalThis.fetch;
let calls = 0;
try {
  globalThis.fetch = async () => ++calls === 1 ? new Response(null, { status: 503 }) : Response.json({ "2026": {} });
  assert.equal(calls, 0);
  await assert.rejects(loadQuestionCatalog());
  const retry = loadQuestionCatalog();
  assert.equal(loadQuestionCatalog(), retry);
  assert.deepEqual(await retry, { "2026": {} });
  await loadQuestionCatalog();
  assert.equal(calls, 2);
} finally {
  globalThis.fetch = original;
}
