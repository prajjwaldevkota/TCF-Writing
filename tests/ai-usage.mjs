import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, moduleUrl } from "./helpers/error-log-modules.mjs";
const { usageCounts } = await import(moduleUrl(compile("server/aiUsage.ts")));

test("Token counts preserve Gemini totals and exclude cached duplicates", () => {
  const usageMetadata = { promptTokenCount:40, cachedContentTokenCount:15, candidatesTokenCount:9, thoughtsTokenCount:4 };
  assert.equal(usageCounts(JSON.stringify({usageMetadata})).p_total,53);
  assert.equal(usageCounts(JSON.stringify({usageMetadata:{...usageMetadata,totalTokenCount:55}})).p_total,55);
  for (const text of ["", "{}", "null", '{"usage":{"inputTokens":-3,"totalTokens":"3"}}']) {
    assert.deepEqual(usageCounts(text), {p_input:0,p_output:0,p_thinking:0,p_total:null});
  }
});
