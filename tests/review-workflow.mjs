import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const compile = (file) =>
  ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const url = (source) =>
  "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const state = url(compile("src/utils/reviewState.ts").replace("../../server/geminiModels", url(compile("server/geminiModels.ts"))));
let calls = 0,
  release;
let hash = "same";
let model = "gemini-test";
let lastForce = false;
let lastModel;
const review = {
  id: "review",
  model: "gemini-test",
  prompt_hash: "same",
  rubric_version: "current",
};
globalThis.__reviewFixture = {
  buildEvaluationInstructions: () => ({
    systemPrompt: "rubric",
    userPrompt: "answers",
    rubricVersion: "current",
  }),
  instructionFingerprint: async () => hash,
  getActiveEvaluatedTasks: () => ["task1"],
  getGeminiModel: () => model,
  matchingJob: false,
  evaluateTcfSubmissionWithGemini: (_result, _key, _model, force) => {
    lastModel = _model;
    lastForce = force;
    calls++;
    return new Promise((resolve) => {
      release = () => resolve(review);
    });
  },
};
const storage = globalThis.localStorage;
globalThis.localStorage = { getItem: () => "en" };
const source = compile("src/services/reviewWorkflow.ts").replace(
  /^import .*;\n/gm,
  "",
);
const setup = `const NOVA_MODEL = "global.amazon.nova-2-lite-v1:0";
import {savedGeminiReview} from ${JSON.stringify(state)};
const {buildEvaluationInstructions,instructionFingerprint,getActiveEvaluatedTasks,evaluateTcfSubmissionWithGemini,getGeminiModel}=globalThis.__reviewFixture;
const pendingEvaluationJobMatches=(_id, model)=>globalThis.__reviewFixture.matchingJob === true || globalThis.__reviewFixture.matchingJob === model;
`;
try {
  const { reviewSubmission, resumeSubmissionReview } = await import(url(setup + source));
  const result = { isPracticeMode: true, aiEvaluation: review };
  assert.equal(await reviewSubmission(result), review);
  assert.equal(calls, 0, "Matching saved review must not spend quota");
  const fallbackReview = {
    ...review,
    model: "gemini-fallback",
    requested_model: model,
  };
  assert.equal(
    await reviewSubmission({ isPracticeMode: true, aiEvaluation: fallbackReview }),
    fallbackReview,
    "Reuse a matching fallback assessment without starting the chain again",
  );
  assert.equal(calls, 0);
  const first = reviewSubmission({});
  const duplicate = reviewSubmission({});
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 1);
  assert.equal(lastModel, "global.amazon.nova-2-lite-v1:0", "New mock exams use Nova");
  release();
  assert.equal(await first, await duplicate);
  const force = reviewSubmission(result, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 2);
  assert.equal(lastForce, true, "Explicit fresh reviews must bypass the durable response cache");
  release();
  await force;
  hash = "changed";
  const changed = reviewSubmission(result);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 3);
  release();
  await changed;
  hash = "same";
  model = "gemini-other";
  const newModel = reviewSubmission(result);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 4, "Changing model must not reuse an older model review");
  release();
  await newModel;
  const beforeResume = calls;
  assert.equal(await resumeSubmissionReview(result), null);
  assert.equal(calls, beforeResume, "Opening a page must not create an unrequested review");
  globalThis.__reviewFixture.matchingJob = true;
  const resumed = resumeSubmissionReview(result);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls, beforeResume + 1, "Recover a requested job even when older feedback is saved");
  release();
  assert.equal(await resumed, review);
  model = "gemini-4-hydrogen";
  globalThis.__reviewFixture.matchingJob = "gemini-3.6-flash";
  const legacy = resumeSubmissionReview(result);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(lastModel, "gemini-3.6-flash", "Resume the pending Flash job after the default changes");
  release();
  assert.equal(await legacy, review);
} finally {
  globalThis.localStorage = storage;
  delete globalThis.__reviewFixture;
}
console.log(
  "PASS: saved-review reuse, concurrent-request suppression, explicit reassessment and changed-input invalidation.",
);
