import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, moduleUrl } from "./helpers/error-log-modules.mjs";
const { usageCounts } = await import(moduleUrl(compile("server/aiUsage.ts")));

test("Token counts preserve Nova totals and exclude cached duplicates", () => {
  const usage = {inputTokens: 40, outputTokens: 9, totalTokens: 49};
  assert.deepEqual(usageCounts(JSON.stringify({usage})), {p_input:40,p_output:9,p_thinking:0,p_total:49});
  const usageMetadata = { promptTokenCount:40, cachedContentTokenCount:15, candidatesTokenCount:9, thoughtsTokenCount:4 };
  assert.equal(usageCounts(JSON.stringify({usageMetadata})).p_total,53);
  assert.equal(usageCounts(JSON.stringify({usageMetadata:{...usageMetadata,totalTokenCount:55}})).p_total,55);
  for (const text of ["", "{}", "null", '{"usage":{"inputTokens":-3,"totalTokens":"3"}}']) {
    assert.deepEqual(usageCounts(text), {p_input:0,p_output:0,p_thinking:0,p_total:null});
  }
});
