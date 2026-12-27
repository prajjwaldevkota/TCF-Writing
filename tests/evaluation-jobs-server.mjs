import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { serverRuntime } from "./helpers/server-runtime.mjs";

const runtime = await serverRuntime();
const envNames = ["GEMINI_MODEL", "EVALUATION_QUEUE_ENABLED", "EVALUATION_PUBLIC_URL", "EVALUATION_WORKER_SECRET", "QSTASH_TOKEN", "SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY", "GEMINI_BACKUP_KEY", "GEMINI_BACKUP_API_KEY", "GEMINI_KEY"];
const savedEnv = Object.fromEntries(envNames.map(name => [name, process.env[name]]));
const oldFetch = globalThis.fetch;
const oldWarn = console.warn;
const jobs = new Map();
const publications = [];
const providerCalls = [];
const usageWrites = [];
const statusSelections = [];
let providerResponses = [];
let publishFails = false;
let claimFails = false;
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const clone = value => JSON.parse(JSON.stringify(value));
const requestBody = () => ({
  id: randomUUID(), token: randomUUID(),
  submission: { year: "2026", month: "Août", combinationNumber: 1, practiceTasks: ["task1"], language: "en",
    answers: {task1:"private essay",task2:"",task3:""} },
});
const enqueue = (body, headers = { Authorization: "Bearer valid-session" }) => runtime.evaluate(new Request("https://app.example/api/evaluate", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
}));
const status = (body, token = body.token) => runtime.evaluate(new Request(`https://app.example/api/evaluate?id=${body.id}`, {
  headers: { "X-TCF-Job-Token": token },
}));
const acceptCache = (body, token = body.token) => runtime.evaluate(new Request("https://app.example/api/evaluate", {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: body.id, token }),
}));
const work = (id, authorized = true) => runtime.worker(new Request("https://app.example/api/evaluation-worker", {
  method: "POST", headers: authorized ? { Authorization: `Bearer ${process.env.EVALUATION_WORKER_SECRET}` } : {},
  body: JSON.stringify({ id }),
}));
const failureCallback = id => runtime.worker(new Request(`https://app.example/api/evaluation-worker?failed=${id}`, {
  method: "POST", headers: { Authorization: `Bearer ${process.env.EVALUATION_WORKER_SECRET}` }, body: JSON.stringify({ sourceMessageId: `message-${id}`, dlqId: "dead-letter-1" }),
}));

try {
  for (const name of envNames) delete process.env[name];
  Object.assign(process.env, {
    EVALUATION_QUEUE_ENABLED: "true", EVALUATION_PUBLIC_URL: "https://app.example", EVALUATION_HOURLY_LIMIT: "100",
    EVALUATION_WORKER_SECRET: "a-test-worker-secret-with-at-least-32-characters",
    QSTASH_TOKEN: "qstash-sentinel", SUPABASE_URL: "https://database.example",
    SUPABASE_SERVICE_ROLE_KEY: "service-sentinel", GEMINI_KEY: "primary-sentinel", GEMINI_BACKUP_KEY: "backup-sentinel",
  });
  console.warn = () => {};
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.hostname === "qstash.upstash.io") {
      publications.push({ url: input, options, body });
      return publishFails ? response({}, 503) : response({ messageId: `message-${body.id}` });
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
      providerCalls.push({ url: input, options });
      assert(providerResponses.length, "Unexpected provider attempt");
      const next = providerResponses.shift();
      if (next instanceof Error) throw next;
      return typeof next === "function" ? next() : next;
    }
    assert.equal(url.hostname, "database.example");
    if (url.pathname === "/auth/v1/user" && options.headers.Authorization === "Bearer admin-session") return response({ id: "admin-user", app_metadata: { role: "admin" } });
    if (url.pathname === "/auth/v1/user") return response({ id: options.headers.Authorization === "Bearer other-session" ? "other-user" : "verified-user" }, ["Bearer valid-session", "Bearer other-session"].includes(options.headers.Authorization) ? 200 : 401);
    if (url.pathname === "/rest/v1/rpc/record_ai_usage") {
      usageWrites.push(body);
      return response({});
    }
    if (url.pathname === "/rest/v1/error_logs") return response([]);
    if (url.pathname === "/rest/v1/rpc/claim_evaluation_job") {
      if (claimFails) return response({}, 503);
      const job = jobs.get(body.job_id);
      if (!job || ["completed", "failed"].includes(job.status) ||
        (job.status === "running" && job.lease_until > Date.now()) || job.attempts >= 9) return response([]);
      Object.assign(job, { status: "running", attempts: job.attempts + 1, lease_token: body.claim_token, lease_until: Date.now() + 180000 });
      return response([clone(job)]);
    }
    assert.equal(url.pathname, "/rest/v1/evaluation_jobs");
    if (options.method === "POST") {
      if (!jobs.has(body.id)) jobs.set(body.id, { created_at: new Date().toISOString(), status: "queued", attempts: 0, next_step: 0, message_id: null, lease_token: null, lease_until: null, response: null, error_code: null, ...body });
      return response([]);
    }
    const id = url.searchParams.get("id")?.slice(3);
    const job = jobs.get(id);
    if (options.method === "PATCH") {
      if (!job || (url.searchParams.has("lease_token") && url.searchParams.get("lease_token") !== `eq.${job.lease_token}`) ||
        (url.searchParams.get("status") === "in.(queued,running,retrying)" && ["completed", "failed"].includes(job.status)) ||
        (url.searchParams.get("status") === "eq.completed" && job.status !== "completed") ||
        (url.searchParams.get("cache_expires_at") === "is.null" && job.cache_expires_at)) return response([]);
      Object.assign(job, body);
      return response([clone(job)]);
    }
    const selection = url.searchParams.get("select");
    if (url.searchParams.has("cache_key")) {
      const matches = [...jobs.values()].filter(item => item.cache_key === url.searchParams.get("cache_key").slice(3) &&
        item.cache_scope === url.searchParams.get("cache_scope").slice(3) && item.status === "completed" &&
        Date.parse(item.cache_expires_at) > Date.parse(url.searchParams.get("cache_expires_at").slice(3))).reverse();
      return response(matches.slice(0, 1).map(item => Object.fromEntries(selection.split(",").map(field => [field, item[field]]))));
    }
    if (url.searchParams.has("user_id") && url.searchParams.has("created_at")) {
      const owner = url.searchParams.get("user_id").slice(3);
      const since = Date.parse(url.searchParams.get("created_at").slice(4));
      const limit = Number(url.searchParams.get("limit") || 100);
      const matches = [...jobs.values()].filter(item => item.user_id === owner && Date.parse(item.created_at) >= since);
      return response(matches.slice(0, limit).map(item => ({ id: item.id })));
    }
    if (selection) {
      statusSelections.push(selection.split(","));
      return response(job ? [Object.fromEntries(selection.split(",").map(field => [field, job[field]]))] : []);
    }
    return response(job ? [clone(job)] : []);
  };
  const catalog = JSON.parse(await readFile("src/data/questions.json", "utf8"));
  // When these historical prompts are repaired the same cases must become gradable.
  const knownSet = catalog["2024"]["Juillet"].find(item => item.combinationNumber === 20);
  for (const practiceTasks of [null, ["task2"], ["task1"]]) {
    const candidate = requestBody();
    Object.assign(candidate.submission, { year: "2024", month: "Juillet", combinationNumber: 20, practiceTasks });
    const allowed = practiceTasks?.[0] === "task1" || Boolean(knownSet.tasks.task2.instruction.trim());
    assert.equal((await enqueue(candidate)).status, allowed ? 202 : 400);
  }
  publications.length = 0;
  const first = requestBody();
  assert.equal((await enqueue(first, {})).status, 401);
  assert.equal((await enqueue(first)).status, 202);
  assert.equal(providerCalls.length, 0, "Enqueue must never wait for Gemini");
  assert.equal(jobs.get(first.id).input.submission.answers.task1, "private essay");
  assert.notEqual(jobs.get(first.id).token_hash, first.token);
  assert.deepEqual(publications[0].body, { id: first.id }, "Only the opaque job id leaves for QStash");
  assert.equal(publications[0].options.headers["Upstash-Retries"], "8");
  assert.equal(publications[0].options.headers["Upstash-Timeout"], "150s");
  assert.equal((await enqueue(first)).status, 202);
  assert.equal(publications.length, 1, "Lost acknowledgements reuse the published job");
  assert.equal((await enqueue({ ...first, request: { contents: [] } })).status, 400);
  assert.equal((await enqueue({ ...first, submission: { ...first.submission, language: "fr" } })).status, 409);
  assert.equal(jobs.get(first.id).input.request, undefined);
  assert.equal((await status(first, randomUUID())).status, 404);
  const visible = await (await status(first)).json();
  assert(!JSON.stringify(visible).includes("private essay"));
  assert(!JSON.stringify(visible).includes("sentinel"));
  assert(statusSelections.length > 0);
  for (const fields of statusSelections) {
    assert(!fields.includes("input"), "Polling must not download the full essay/prompt from Supabase");
    assert(fields.includes("token_hash"), "Projected reads must still check the job capability");
    assert(fields.includes("response"), "Completed results remain retrievable");
  }
  assert.equal((await work(first.id, false)).status, 401);
  assert.equal(providerCalls.length, 0);

  // Quota rejections use the backup key on the same model; no in-handler retries.
  providerResponses = [response({}, 429), response({ candidates: [] })];
  assert.equal((await work(first.id)).status, 503);
  assert.equal(providerCalls.length, 1);
  assert.equal(jobs.get(first.id).status, "retrying");
  assert.equal((await work(first.id)).status, 200);
  assert.equal(jobs.get(first.id).status, "completed");
  assert.equal(providerCalls.at(-1).options.headers["x-goog-api-key"], "backup-sentinel");
  assert.equal(JSON.parse(providerCalls[0].options.body).generationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.equal(JSON.parse(providerCalls[1].options.body).generationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.equal(jobs.get(first.id).model, "gemini-helium");
  assert.equal((await work(first.id)).status, 200);
  assert.equal(providerCalls.length, 2, "Duplicate completed delivery does not spend quota");
  await failureCallback(first.id);
  assert.equal(jobs.get(first.id).status, "completed", "Late failure callback cannot erase success");
  assert.equal((await (await status(first)).json()).response, null);

  const single = requestBody();
  await enqueue(single);
  assert.equal(publications.at(-1).options.headers["Upstash-Retry-Delay"], "min(10000, 2000 * pow(2, retried))");
  jobs.get(single.id).created_at = new Date(Date.now() - 241_000).toISOString();
  assert.deepEqual(usageWrites.map(u => [u.p_status, u.p_key, u.p_stage, u.p_total]),
    [[429, "primary", "grading", null], [200, "backup", "grading", null]]);
  const attemptsBeforeExpiry = providerCalls.length;
  assert.equal((await work(single.id)).status, 200);
  assert.equal(jobs.get(single.id).error_code, "timeout");
  assert.equal(providerCalls.length, attemptsBeforeExpiry);

  const timeoutJob = requestBody();
  await enqueue(timeoutJob);
  const timeout = new Error("primary-sentinel"); timeout.name = "TimeoutError";
  providerResponses = [timeout, response({ candidates: [] })];
  assert.equal((await work(timeoutJob.id)).status, 503);
  assert.equal(jobs.get(timeoutJob.id).next_step, 2, "Helium deadline advances past backup key to Hydrogen");
  assert.equal((await work(timeoutJob.id)).status, 200);
  assert(providerCalls.at(-1).url.includes("gemini-4-hydrogen"));

  // Headers can arrive before the provider's body finishes. A 200 header
  // must not turn a body deadline into a permanent job failure.
  const stalledBodyJob = requestBody();
  await enqueue(stalledBodyJob);
  providerResponses = [
    { status: 200, ok: true, text: async () => { throw timeout; } },
    response({ candidates: [] }),
  ];
  assert.equal((await work(stalledBodyJob.id)).status, 503);
  assert.equal(jobs.get(stalledBodyJob.id).status, "retrying");
  assert.equal(jobs.get(stalledBodyJob.id).next_step, 2);
  assert.equal((await work(stalledBodyJob.id)).status, 200);
  assert.equal(jobs.get(stalledBodyJob.id).model, "gemini-4-hydrogen");

  const bothKeysFail = requestBody();
  await enqueue(bothKeysFail);
  const start = providerCalls.length;
  providerResponses = [response({}, 429), timeout, response({ candidates: [] })];
  for (const expectedStatus of [503, 503, 200]) {
    assert.equal((await work(bothKeysFail.id)).status, expectedStatus);
  }
  assert.deepEqual(providerCalls.slice(start).map(call => [
    new URL(call.url).pathname.split("/").pop().split(":")[0], call.options.headers["x-goog-api-key"],
  ]), [
    ["gemini-helium", "primary-sentinel"], ["gemini-helium", "backup-sentinel"],
    ["gemini-4-hydrogen", "primary-sentinel"],
  ]);

  const deadPrimaryJob = requestBody();
  await enqueue(deadPrimaryJob);
  const deadStart = providerCalls.length;
  providerResponses = [response({}, 401), timeout, response({ candidates: [] })];
  for (const expectedStatus of [503, 503, 200]) {
    assert.equal((await work(deadPrimaryJob.id)).status, expectedStatus);
  }
  assert.deepEqual(providerCalls.slice(deadStart).map(call => [
    new URL(call.url).pathname.split("/").pop().split(":")[0], call.options.headers["x-goog-api-key"],
  ]), [
    ["gemini-helium", "primary-sentinel"], ["gemini-helium", "backup-sentinel"],
    ["gemini-4-hydrogen", "backup-sentinel"],
  ], "A rejected primary credential is skipped on subsequent fallback models");

  process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
  const lite = requestBody();
  await enqueue(lite);
  const beforeLite = providerCalls.length;
  providerResponses = [response({}, 503), response({}, 503), response({ candidates: [] })];
  for (const expectedStatus of [503, 503, 200]) {
    assert.equal((await work(lite.id)).status, expectedStatus);
  }
  assert.deepEqual(providerCalls.slice(beforeLite).map(call => new URL(call.url).pathname.split("/").pop().split(":")[0]),
    ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"]);
  assert.equal(jobs.get(lite.id).model, "gemini-3.8-flash");
  assert.equal(jobs.get(lite.id).status, "completed");

  // Resume a pre-deployment Lite job after its primary model returned 503.
  const resumed = requestBody();
  await enqueue(resumed);
  Object.assign(jobs.get(resumed.id), { status: "retrying", attempts: 1, next_step: 2 });
  providerResponses = [response({ candidates: [] })];
  assert.equal((await work(resumed.id)).status, 200);
  assert.equal(jobs.get(resumed.id).model, "gemini-3.6-flash");

  delete process.env.GEMINI_MODEL;
  const concurrent = requestBody();
  await enqueue(concurrent);
  let release;
  providerResponses = [() => new Promise(resolve => { release = () => resolve(response({ candidates: [] })); })];
  const active = work(concurrent.id);
  while (!release) await new Promise(resolve => setImmediate(resolve));
  const before = providerCalls.length;
  assert.equal((await work(concurrent.id)).status, 503);
  assert.equal(providerCalls.length, before, "An active lease suppresses concurrent delivery");
  release(); await active;

  for (const providerResponse of [response({}, 400), new Response("broken-json")]) {
    const invalid = requestBody(); await enqueue(invalid);
    providerResponses = [providerResponse];
    assert.equal((await work(invalid.id)).status, 200);
    assert.equal(jobs.get(invalid.id).status, "failed", "Permanent failures do not retry generation");
  }
  const exhausted = requestBody(); await enqueue(exhausted);
  providerResponses = Array.from({ length: 8 }, () => response({}, 429));
  for (let i = 0; i < 8; i++) await work(exhausted.id);
  assert.equal(jobs.get(exhausted.id).status, "failed");
  assert.equal(providerResponses.length, 0);
  assert.equal((await work(exhausted.id)).status, 200);

  const missed = requestBody();
  publishFails = true;
  assert.equal((await enqueue(missed)).status, 503);
  assert(jobs.has(missed.id), "A queue outage must not discard the essay");
  publishFails = false;
  assert.equal((await enqueue(missed)).status, 202);
  assert.equal(jobs.get(missed.id).attempts, 0);
  await failureCallback(missed.id);
  assert.equal(jobs.get(missed.id).error_code, "delivery_exhausted");
  assert.equal(jobs.get(missed.id).dead_letter_id, "dead-letter-1");
  const ownerJob = requestBody();
  assert.equal((await enqueue(ownerJob, { Authorization: "Bearer valid-session" })).status, 202);
  assert.equal(jobs.get(ownerJob.id).user_id, "verified-user");
  assert.equal((await enqueue(requestBody(), { Authorization: "Bearer forged-session" })).status, 401);
  assert.equal((await enqueue(requestBody(), { Origin: "https://other.example" })).status, 403);
  claimFails = true;
  assert.equal((await work(ownerJob.id)).status, 503, "Storage errors must not acknowledge queue delivery");
  claimFails = false;

  const cachePayload = { candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ feedback_language: "en", tasks: { task1: { feedback: "Clear writing" } } }) }] } }] };
  const privateCache = { Authorization: "Bearer valid-session" };
  const cacheRequest = { ...requestBody(), rubricVersion: "rubric-v1" };
  await enqueue(cacheRequest, privateCache);
  providerResponses = [response(cachePayload)];
  await work(cacheRequest.id);
  const completedCache = jobs.get(cacheRequest.id);
  assert(completedCache.cache_key);
  assert.equal(completedCache.cache_expires_at, null, "Provider output must not be cached before browser validation");
  assert.equal((await acceptCache(cacheRequest, randomUUID())).status, 404);
  assert.equal(completedCache.cache_expires_at, null);
  assert.equal((await enqueue({ ...cacheRequest, id: randomUUID(), token: randomUUID() }, privateCache)).status, 202, "Unvalidated output must not be reused");
  assert.equal((await acceptCache(cacheRequest)).status, 200);
  assert(completedCache.cache_expires_at);
  const beforeCache = publications.length;
  const providerCount = providerCalls.length;
  const duplicate = { ...cacheRequest, id: randomUUID(), token: randomUUID(), submission: { ...cacheRequest.submission, id: "another-copy" } };
  const hit = await enqueue(duplicate, privateCache);
  assert.equal(hit.status, 200);
  assert.equal((await hit.json()).response, null, "The polling client receives no provider envelope");
  assert.equal(publications.length, beforeCache, "A cache hit must not publish another queue message");
  assert.equal(providerCalls.length, providerCount, "A cache hit must not call Gemini");
  assert.equal(jobs.get(duplicate.id).attempts, 0);
  assert.equal(jobs.get(duplicate.id).cache_expires_at, completedCache.cache_expires_at, "Reading a cache entry must not extend its lifetime");
  await acceptCache(duplicate);
  assert.equal(jobs.get(duplicate.id).cache_expires_at, completedCache.cache_expires_at);
  assert.equal((await status(duplicate)).status, 200, "Cached jobs retain their own read capability");
  assert.equal((await status(duplicate, cacheRequest.token)).status, 404);

  for (const change of [
    { submission: { ...cacheRequest.submission, language: "fr" } },
    { submission: { ...cacheRequest.submission, answers: {task1:"changed essay",task2:"",task3:""} } },
    { force: true },
  ]) {
    const changed = { ...cacheRequest, ...change, id: randomUUID(), token: randomUUID() };
    assert.equal((await enqueue(changed, privateCache)).status, 202, "Changed input and explicit fresh requests must bypass completed cache entries");
  }
  assert.equal((await enqueue({ ...cacheRequest, id: randomUUID(), token: randomUUID() }, { "X-TCF-Cache-Token": randomUUID() })).status, 401, "A guest capability cannot authorize a review");
  completedCache.cache_expires_at = new Date(Date.now() - 1000).toISOString();
  jobs.get(duplicate.id).cache_expires_at = completedCache.cache_expires_at;
  assert.equal((await enqueue({ ...cacheRequest, id: randomUUID(), token: randomUUID() }, privateCache)).status, 202, "Expired cache entries must not be used");

  const ownerCache = { ...requestBody(), rubricVersion: "rubric-v1" };
  await enqueue(ownerCache, { Authorization: "Bearer valid-session" });
  providerResponses = [response(cachePayload)];
  await work(ownerCache.id);
  await acceptCache(ownerCache);
  assert.equal((await enqueue({ ...ownerCache, id: randomUUID(), token: randomUUID() }, { Authorization: "Bearer valid-session" })).status, 200, "A signed-in owner can reuse cached output across browser capabilities");
  assert.equal((await enqueue({ ...ownerCache, id: randomUUID(), token: randomUUID() }, { Authorization: "Bearer other-session" })).status, 202, "Owners must not share private cache entries");
  assert.equal((await enqueue({ ...ownerCache, id: randomUUID(), token: randomUUID() }, { Authorization: "Bearer forged-session" })).status, 401);

  const blocked = { ...requestBody(), force: true };
  await enqueue(blocked, privateCache);
  providerResponses = [response({ candidates: [{ finishReason: "MAX_TOKENS", content: cachePayload.candidates[0].content }] })];
  await work(blocked.id);
  assert.equal(jobs.get(blocked.id).cache_key, null, "Truncated or blocked provider output must not enter the cache");
  assert.equal((await enqueue({ ...blocked, id: randomUUID(), token: randomUUID() }, privateCache)).status, 202);

  const examInput = requestBody();
  examInput.submission.practiceTasks = null;
  const admin = { Authorization: "Bearer admin-session" };
  for (const headers of [admin, { Authorization: "Bearer valid-session" }]) {
    const exam = { ...examInput, id: randomUUID() };
    await enqueue(exam, headers);
    assert.equal(jobs.get(exam.id).input.model, "gemini-helium");
  }
  examInput.submission.useNova = true;
  await enqueue(examInput);
  assert.equal(jobs.get(examInput.id).input.model, "gemini-helium");
  const direct = (await runtime.load("api/gemini.js")).default.fetch;
  for (const [model, failure, headers] of [
    ["gemini-helium", 503, admin],
    ["gemini-helium", 429, admin],
    ["gemini-4-hydrogen", 503, admin],
    ["gemini-3.6-flash", timeout, admin],
    ["gemini-3.6-flash", 404, admin],
    ["gemini-3.6-flash", 429, admin],
    ["gemini-3.8-flash", 503, admin],
    ["gemini-3.6-flash", 503, { Authorization: "Bearer valid-session" }],
  ]) {
    process.env.GEMINI_MODEL = model;
    const task = requestBody();
    task.submission.useNova = true;
    const failures = [404, 429].includes(failure) ? 2 : 1;
    for (const queued of [true, false]) {
      const start = providerCalls.length;
      providerResponses = Array.from({ length: failures }, () => failure === timeout ? timeout : response({}, failure));
      providerResponses.push(response(cachePayload));
      if (queued) {
        assert.equal((await enqueue(task, headers)).status, 202);
        assert.equal(jobs.get(task.id).input.model, model);
        const count = providerResponses.length;
        for (let i = 0; i < count; i++) await work(task.id);
        assert.equal(jobs.get(task.id).status, "completed");
      } else {
        // A minimal final response reaches assessment validation without calling verification.
        await direct(new Request("https://app.example/api/gemini", {
          method: "POST", headers, body: JSON.stringify({ submission: task.submission }),
        }));
      }
      const calls = providerCalls.slice(start);
      assert.equal(calls.length, failures + 1);
      assert(calls.slice(0, failures).every(call => call.url.includes(model)));
      if (model === "gemini-helium") assert.match(calls.at(-1).url, /gemini-4-hydrogen:generateContent/);
      assert.match(calls.at(-1).url, /generativelanguage/);
    }
  }
  delete process.env.GEMINI_MODEL;
  // Reopening a pre-migration job must reuse the existing capability and grade via Gemini.
  const legacy = { ...examInput, id: randomUUID(), token: randomUUID() };
  assert.equal((await enqueue(legacy, admin)).status, 202);
  const existing = jobs.get(legacy.id);
  assert.equal(existing.input.submission.useNova, undefined);
  existing.input.model = "global.amazon.nova-2-lite-v1:0";
  existing.input.submission.useNova = true;
  const { hash } = await runtime.load("server/evaluationJobs.js");
  existing.input_hash = hash(JSON.stringify(existing.input.submission));
  delete legacy.submission.useNova;
  assert.equal((await enqueue(legacy, admin)).status, 202);
  providerResponses = [response(cachePayload)];
  assert.equal((await work(legacy.id)).status, 200);
  assert.match(providerCalls.at(-1).url, /generativelanguage.*gemini-/);
  assert.equal(jobs.get(legacy.id).status, "completed");

  const gem = data => response({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(data) }] } }],
    usageMetadata: { promptTokenCount: 31, candidatesTokenCount: 11, thoughtsTokenCount: 5, totalTokenCount: 47 } });
  const outage = { ...requestBody(), force: true };
  const offset = providerCalls.length;
  providerResponses = [response({}, 503),response({}, 503),gem({feedback_language:"en",tasks:{task1:{feedback:"Ok"}}})];
  assert.equal((await enqueue(outage)).status,202);
  for (const code of [503,503,200]) assert.equal((await work(outage.id)).status,code);
  const attempts = providerCalls.slice(offset);
  assert(attempts.every(a => new URL(a.url).hostname === "generativelanguage.googleapis.com"), "Only Gemini is contacted");
  const finished = jobs.get(outage.id);
  assert.match(finished.model,/^gemini-/);
  assert.equal(finished.response.candidates[0].finishReason,"STOP");
  assert.doesNotMatch(JSON.stringify(finished),/sentinel/);
  assert.equal(usageWrites.at(-1).p_total,47);

  const {reviewTransport} = await runtime.load("server/reviewTransport.js");
  const {prepareReview} = await runtime.load("server/reviewSubmission.js");
  const review = prepareReview(outage.submission);
  const sendDirect = (stage="grading",model=review.model) => reviewTransport(new Request("https://app.example"),review.request,model,stage,Date.now()+150000,true);
  providerResponses = [response({},503),response({},503),response({},401),response(cachePayload)];
  const recovered = await sendDirect();
  assert.match(recovered.model,/^gemini-/);
  assert.notEqual(recovered.model,review.model);
  for (const blocked of [response({},400),response({promptFeedback:{blockReason:"SAFETY"}}),response(cachePayload)]) {
    const before = providerCalls.length;
    providerResponses = [blocked];
    assert.equal((await sendDirect()).model,review.model);
    assert.equal(providerCalls.length,before+1);
  }
  const sample = { feedback_language:"en", tasks:{task1:{
    feedback:"Short answer", communication_pass:"Brief", language_pass:"Brief",
    task_fulfilment_audit:[{requirement:"Write",met:false,finding:"Incomplete"}],
    syntactic_and_lexical_inventory:{structures:[],recurrent_errors:[]},
    domains:{linguistic:"Short",pragmatic:"Incomplete",sociolinguistic:"Neutral"},
    range:null,withholding_reason:"Too short",priorities:[],risks:[],mistakes:[]}}};
  providerResponses = [response({},503),response({},503),gem(sample),
    gem({task1:{accepted:[],remaining_errors:[],model_answer_ok:false}})];
  const finalReview = await direct(new Request("https://app.example/api/gemini", {
    method:"POST", headers:{Authorization:"Bearer valid-session"},body:JSON.stringify({submission:outage.submission})}));
  assert.equal(finalReview.status,200);
  const graded = await finalReview.json();
  assert.match(graded.model,/^gemini-/);
  assert.notEqual(graded.model,review.model);
  assert.equal(graded.requested_model,review.model);
  assert.equal(graded.pedagogical.tasks.task1.corrections_checked,true);
  assert.doesNotMatch(JSON.stringify(graded),/sentinel/);
  assert.equal(usageWrites.at(-1).p_stage,"verification");
  const fetchReview = (submission, extra = {}, owner = "valid-session") => direct(new Request("https://app.example/api/gemini", {
    method:"POST", headers:{Authorization:"Bearer " + owner}, body:JSON.stringify({submission,...extra})}));
  const countBeforeReuse = providerCalls.length;
  const repeat = await fetchReview(outage.submission);
  assert.equal(repeat.headers.get("X-TCF-Cache"), "hit");
  assert.deepEqual((await repeat.json()).pedagogical,graded.pedagogical);
  const copy = requestBody();
  const originalKey = process.env.GEMINI_KEY;
  const backupKey = process.env.GEMINI_BACKUP_KEY;
  const token = process.env.QSTASH_TOKEN;
  delete process.env.GEMINI_KEY;
  delete process.env.GEMINI_BACKUP_KEY;
  delete process.env.QSTASH_TOKEN;
  assert.equal((await enqueue(copy)).status,200,"A direct cache hit works even with queue and provider credentials offline");
  const cached = await fetchReview(copy.submission,{job:{id:copy.id,token:copy.token}});
  assert.equal(cached.headers.get("X-TCF-Cache"), "hit");
  assert.equal((await cached.json()).model, graded.model);
  assert.equal(providerCalls.length,countBeforeReuse,"Reuse both stages across providers and delivery paths");
  process.env.GEMINI_KEY = originalKey;
  process.env.GEMINI_BACKUP_KEY = backupKey;
  process.env.QSTASH_TOKEN = token;
  const gemini = data => response({ candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(data)}]}}] });
  const verdict = {task1:{accepted:[],remaining_errors:[],model_answer_ok:false}};
  const fresh = {...requestBody(),force:true};
  assert.equal((await enqueue(fresh)).status,202);
  providerResponses = [gemini(sample),gemini(verdict)];
  assert.equal((await work(fresh.id)).status,200);
  const handle = {job:{id:fresh.id,token:fresh.token}};
  assert.equal((await fetchReview(fresh.submission,handle)).status,200);
  assert.equal((await acceptCache(fresh)).status,200);
  assert.equal((await fetchReview(fresh.submission)).headers.get("X-TCF-Cache"),"hit");
  assert.equal(providerCalls.length,countBeforeReuse+2,"Queued verification must be reusable by direct grading");
  const expiry = jobs.get(fresh.id).cache_expires_at;
  jobs.get(fresh.id).response.verification.key = "old-verification-contract";
  providerResponses = [gemini(verdict)];
  assert.equal((await fetchReview(fresh.submission)).headers.get("X-TCF-Cache"),"grade");
  assert.equal((await fetchReview(fresh.submission)).headers.get("X-TCF-Cache"),"hit");
  assert.equal(jobs.get(fresh.id).cache_expires_at,expiry);
  assert.equal(providerCalls.length,countBeforeReuse+3,"A stale verdict triggers exactly one verification");
  for (const [options,owner] of [[{force:true},"valid-session"],[{},"other-session"]]) {
    providerResponses = [gemini(sample),gemini(verdict)];
    assert.equal((await fetchReview(fresh.submission,options,owner)).headers.get("X-TCF-Cache"),"miss");
    assert.equal(providerResponses.length,0);
  }
  process.env.EVALUATION_QUEUE_ENABLED = "false";
  assert.equal((await enqueue(requestBody())).headers.get("X-TCF-Queue-Disabled"), "1");
  assert.equal((await status(first)).status, 200, "Existing jobs remain readable when new queued jobs are disabled");

  const sql = await readFile("supabase/evaluation-jobs.sql", "utf8");
  assert(sql.includes("enable row level security"));
  assert(sql.includes("revoke all on function public.claim_evaluation_job(uuid, uuid) from public, anon, authenticated"));
  assert(sql.includes("supabase_realtime add table public.evaluation_jobs"));
  console.log("PASS: durable enqueue, capability/owner isolation, one provider call per delivery, leases, retry/fallback, terminal failures, queue outages, and safe job recovery.");
} finally {
  globalThis.fetch = oldFetch;
  console.warn = oldWarn;
  for (const name of envNames) {
    if (savedEnv[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[name];
  }
  await runtime.cleanup();
}
