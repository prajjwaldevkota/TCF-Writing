import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { randomUUID, createHash } from "node:crypto";

const original = { fetch: globalThis.fetch, localStorage: globalThis.localStorage, setTimeout: globalThis.setTimeout, document: globalThis.document };
const stored = new Map();
const references = [];
let removeCount = 0;
let realtimeListener;
let eventOnSubscribe = null;
const channel = {
  on(_event, _filter, listener) { realtimeListener = listener; return this; },
  subscribe() { if (eventOnSubscribe) realtimeListener({ new: { status: eventOnSubscribe } }); return this; },
};
globalThis.__jobClient = {
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "owner-session" } } }) },
    channel: () => channel,
    removeChannel: () => { removeCount++; },
  },
  createLogRequestId: randomUUID,
  instructionFingerprint: async value => createHash("sha256").update(value).digest("hex"),
};
globalThis.localStorage = {
  get length() { return stored.size; },
  getItem: key => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
  removeItem: key => stored.delete(key),
  key: index => [...stored.keys()][index] ?? null,
};
const pollDelays = [];
globalThis.document = { visibilityState: "visible" };
globalThis.setTimeout = (callback, ms, ...args) => {
  if ([30_000, 120_000].includes(ms)) {
    pollDelays.push(ms);
    return original.setTimeout(callback, 0, ...args);
  }
  return original.setTimeout(callback, ms === 3000 ? 0 : ms, ...args);
};
const source = ts.transpileModule(fs.readFileSync("src/services/evaluationJobs.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/^import .*;\n/gm, "");
const { queueEvaluation, hasPendingEvaluationJob, pendingEvaluationJobMatches } = await import(
  "data:text/javascript;base64," + Buffer.from("const {supabase,createLogRequestId,instructionFingerprint}=globalThis.__jobClient;\n" + source).toString("base64"),
);
const input = {
  result: { id: "submission-1", answers: { task1: "Essay" }, combination: { tasks: {} } },
  model: "gemini-3.6-flash", fingerprint: "essay-and-language-hash", language: "en",
  request: { contents: [] },
  rubricVersion: "test-v1",
};
const response = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json", ...headers } });
const done = id => ({ id, status: "completed", model: "gemini-3.6-flash", key_source: "backup", response: { candidates: [] } });
try {
  // Explicitly disabled queues fall back to the existing synchronous transport.
  globalThis.fetch = async () => response({}, 409, { "X-TCF-Queue-Disabled": "1" });
  assert.equal(await queueEvaluation(input), null);
  assert.equal(hasPendingEvaluationJob(input.result.id), false);

  let polls = 0;
  const acknowledgements = [];
  globalThis.fetch = async (url, options) => {
    if (options.method === "PATCH") { acknowledgements.push(JSON.parse(options.body)); return response({ ok: true }); }
    if (options.method === "POST") {
      const body = JSON.parse(options.body); references.push(body);
      assert.equal(options.headers.Authorization, "Bearer owner-session");
      return response({ id: body.id, status: "queued" }, 202);
    }
    polls++;
    assert.equal(options.headers["X-TCF-Job-Token"], references.at(-1).token);
    return response(done(references.at(-1).id));
  };
  const complete = await queueEvaluation(input);
  assert.equal(complete.model, "gemini-3.6-flash");
  assert.equal(complete.keySource, "backup");
  assert.equal(polls, 1);
  assert.equal(pollDelays.at(-1), 30_000, "Visible tabs poll at most once every 30 seconds");
  assert.equal(removeCount, 1, "Realtime subscriptions must be cleaned up");
  assert.equal(hasPendingEvaluationJob(input.result.id), true, "Worker completion stays resumable until feedback is saved");
  const resumed = await queueEvaluation({ ...input, force: true });
  assert.deepEqual(resumed.job, complete.job, "Reload during verification must reuse the completed grade");
  await resumed.acceptCache();
  assert.equal(hasPendingEvaluationJob(input.result.id), false);
  assert.equal(acknowledgements.length, 1);
  assert.equal(acknowledgements[0].id, references.at(-1).id);
  assert.equal(acknowledgements[0].token, references.at(-1).token);

  globalThis.document.visibilityState = "hidden";
  await queueEvaluation({ ...input, fingerprint: "hidden-tab" });
  assert.equal(pollDelays.at(-1), 120_000, "Background tabs poll only every two minutes");
  globalThis.document.visibilityState = "visible";
  const beforeRealtime = pollDelays.length;
  eventOnSubscribe = "completed";
  await queueEvaluation({ ...input, fingerprint: "realtime-complete" });
  assert.equal(pollDelays.length, beforeRealtime, "Realtime completion must not wait for the polling timer");
  eventOnSubscribe = "running";
  await queueEvaluation({ ...input, fingerprint: "realtime-running" });
  assert.equal(pollDelays.length, beforeRealtime + 1, "Intermediate Realtime events must not trigger extra status reads");
  const attempts = [];
  globalThis.window = new EventTarget();
  window.addEventListener("tcf-review-queued", event => attempts.push(event.detail.retryAttempt));
  try {
    eventOnSubscribe = "retrying";
    await queueEvaluation({ ...input, fingerprint: "retry-notice" });
    assert.deepEqual(attempts, [0, 1, 0], "Polling completion clears the Realtime retry notice");
  } finally {
    delete globalThis.window;
  }
  eventOnSubscribe = null;

  for (const [name, steps, succeeds] of [
    ["recovers", ["offline", 503, 200], true],
    ["bounded", [503, 503, 503], false],
    ["invalid capability", [404], false],
  ]) {
    let posts = 0;
    let reads = 0;
    let jobId;
    globalThis.fetch = async (url, options) => {
      if (options.method === "POST") {
        posts++;
        jobId = JSON.parse(options.body).id;
        return response({ id: jobId, status: "queued" }, 202);
      }
      assert.equal(url, `/api/evaluate?id=${jobId}`);
      const step = steps[reads++];
      if (step === "offline") throw new TypeError("offline");
      return response(done(jobId), step);
    };
    const review = queueEvaluation({ ...input, fingerprint: name });
    if (succeeds) await review;
    else await assert.rejects(review, /reopen/i);
    assert.equal(posts, 1);
    assert.equal(reads, steps.length);
    assert.equal(pendingEvaluationJobMatches(input.result.id, input.model, name), true);
    stored.clear();
  }

  // A failed POST acknowledgement keeps its capability, even before success
  // is known. Reopening must submit exactly the same id, not spend new quota.
  globalThis.fetch = async (_url, options) => {
    references.push(JSON.parse(options.body));
    throw new TypeError("connection lost after enqueue");
  };
  await assert.rejects(queueEvaluation(input), /reopen|Reopen/);
  const interrupted = references.at(-1);
  assert.equal(hasPendingEvaluationJob(input.result.id), true);
  assert.equal(pendingEvaluationJobMatches(input.result.id, input.model, input.fingerprint), true);
  assert.equal(pendingEvaluationJobMatches(input.result.id, input.model, "changed-answer-or-language"), false);
  assert.equal(pendingEvaluationJobMatches("different-submission", input.model, input.fingerprint), false);
  globalThis.fetch = async (_url, options) => {
    if (options.method === "PATCH") return response({ ok: true });
    const body = JSON.parse(options.body); references.push(body);
    return response(done(body.id));
  };
  await queueEvaluation(input);
  assert.equal(references.at(-1).id, interrupted.id);
  assert.equal(references.at(-1).token, interrupted.token);
  assert.equal(hasPendingEvaluationJob(input.result.id), true);

  globalThis.fetch = async (_url, options) => {
    references.push(JSON.parse(options.body));
    throw new TypeError("lost acknowledgement");
  };
  await assert.rejects(queueEvaluation(input));
  globalThis.fetch = async () => response({}, 409, { "X-TCF-Queue-Disabled": "1" });
  await assert.rejects(queueEvaluation(input), /reopen/i, "Never start synchronous work while a saved job may still be running");

  globalThis.fetch = async (_url, options) => options.method === "POST"
    ? response({}, 409, { "X-TCF-Queue-Disabled": "1" })
    : response(done(references.at(-1).id));
  assert.equal((await queueEvaluation(input)).model, "gemini-3.6-flash", "Previously queued results remain collectable when enqueue is disabled");

  globalThis.fetch = async (_url, options) => {
    references.push(JSON.parse(options.body));
    throw new TypeError("lost acknowledgement");
  };
  await assert.rejects(queueEvaluation(input));

  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    return response({ id: body.id, status: "failed", error_code: "delivery_exhausted" });
  };
  await assert.rejects(queueEvaluation(input), /delivery_exhausted/);
  assert.equal(hasPendingEvaluationJob(input.result.id), false);
  const before = references.at(-1).id;
  globalThis.fetch = async (_url, options) => {
    if (options.method === "PATCH") return response({ ok: true });
    const body = JSON.parse(options.body); references.push(body);
    return response(done(body.id));
  };
  await queueEvaluation(input);
  assert.notEqual(references.at(-1).id, before, "An explicit request after failure can start a new job");
  const cachedId = references.at(-1).id;
  const removedBeforeCacheHit = removeCount;
  await (await queueEvaluation(input)).acceptCache();
  assert.equal(removeCount, removedBeforeCacheHit, "A completed response needs no Realtime subscription");
  assert.equal(references.at(-1).id, cachedId, "Normal repeated requests reuse the completed job capability");
  await (await queueEvaluation({ ...input, force: true })).acceptCache();
  assert.notEqual(references.at(-1).id, cachedId, "Explicit fresh review creates a new job");
  assert.equal(references.at(-1).force, true, "Fresh-review intent reaches the server cache");
  assert.equal(references.at(-1).rubricVersion, undefined);
  const oldRubricJob = references.at(-1).id;
  await queueEvaluation({ ...input, rubricVersion: "test-v2" });
  assert.notEqual(references.at(-1).id, oldRubricJob, "A rubric change must invalidate browser job reuse");
  const rejected = await queueEvaluation(input);
  const rejectedId = references.at(-1).id;
  rejected.rejectCache();
  await queueEvaluation(input);
  assert.notEqual(references.at(-1).id, rejectedId, "Rejected assessments must remain retryable");
  assert.equal(references.at(-1).force, true, "Retry after rejected feedback must bypass the response cache");
  console.log("PASS: queue opt-in, owner Realtime/polling, persistent recovery after lost acknowledgement, exact input matching, cleanup, and no duplicate synchronous fallback.");
} finally {
  Object.assign(globalThis, original);
  delete globalThis.__jobClient;
}
