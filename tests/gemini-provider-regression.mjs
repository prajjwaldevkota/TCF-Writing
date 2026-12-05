import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { createHash } from "node:crypto";
const compile = (file) =>
  ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const url = (source) =>
  "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const stored = new Map();
const oldStorage = globalThis.localStorage,
  oldFetch = globalThis.fetch;
globalThis.localStorage = {
  getItem: (key) => stored.get(key) || null,
  setItem: (key, value) => stored.set(key, value),
  removeItem: (key) => stored.delete(key),
};
globalThis.__geminiEnv = {};
globalThis.__reviewErrors = [];
const settingsUrl = url(
  compile("src/utils/geminiSettings.ts").replaceAll("../../server/geminiModels.js", url(compile("server/geminiModels.ts"))).replaceAll(
    "import.meta.env",
    "globalThis.__geminiEnv",
  ),
);
const settings = await import(settingsUrl);
const rateUrl = url(compile("src/services/providerRateLimit.ts"));
const parserUrl = url(compile("src/services/aiJson.ts"));
globalThis.__geminiFixture = {
  buildEvaluationInstructions: () => ({
    systemPrompt: "rubric",
    userPrompt: "answers",
    rubricVersion: "current",
    generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
  }),
  instructionFingerprint: async (text) =>
    createHash("sha256").update(text).digest("hex"),
  validatePedagogicalAssessment: (raw) => {
    if (raw.invalid) throw new Error("Invalid evidence");
    return {
      ...raw,
      feedback_language: "fr",
      tasks: { task1: { feedback: "Bilan", mistakes: [], model_answer: "" } },
    };
  },
};
const source = compile("src/services/geminiEvaluator.ts")
  .replace(/^import .*;\n/gm, "")
  .replace(/^export \{.*\} from .*;\n/gm, "");
const setup = `import { NOVA_MODEL } from ${JSON.stringify(url(compile("server/geminiModels.ts")))};
import {prepareGeminiRequest,gradingAttemptMs,singleTaskGradingMs,verificationMs} from ${JSON.stringify(url(compile("server/geminiRequest.ts")))};
import {safeParseGeminiJson} from ${JSON.stringify(parserUrl)};
import {getRateLimitDeadline,recordRateLimit,rateLimitMessage} from ${JSON.stringify(rateUrl)};
import {getGeminiModel,getGeminiModelChain} from ${JSON.stringify(settingsUrl)};
const {buildEvaluationInstructions,instructionFingerprint,validatePedagogicalAssessment}=globalThis.__geminiFixture;
import { verifyCorrections as actualVerification } from ${JSON.stringify(url(compile("src/services/correctionVerification.ts")))};
const verifyCorrections=(...args)=>globalThis.__geminiFixture.checkEdits ? actualVerification(...args) : Promise.resolve();
const createLogRequestId=()=>crypto.randomUUID();
const getClientDiagnostics=()=>({browser:"chrome",platform:"windows",viewport_width:1536,viewport_height:740,online:true});
const reportReviewError=entry=>globalThis.__reviewErrors.push(entry);
const supabase={auth:{getSession:async()=>({data:{session:{access_token:"fixture"}}})}};
const queueEvaluation=async()=>globalThis.__geminiFixture.queued||null;
`;
const { evaluateTcfSubmissionWithGemini: evaluate } = await import(
  url(setup + source)
);
const input = {
  isPracticeMode: true,
  combination: {tasks:{task1:{instruction:"Invite a friend."}}},
  practiceTasks: ["task1"],
  answers: { task1: "Bonjour", task2: "", task3: "" },
};
const success = (content = "{}", reason = "STOP") =>
  new Response(
    JSON.stringify({
      candidates: [
        { content: { parts: [{ text: content }] }, finishReason: reason },
      ],
    }),
    { headers: { "Content-Type": "application/json" } },
  );
let calls = [];
const oldNow = Date.now;
let clock = oldNow();
Date.now = () => clock;
function arrange(primary, backup, responses) {
  clock += 1_000_000;
  stored.clear();
  stored.set("tcf_gemini_api_key", primary);
  stored.set("tcf_gemini_backup_api_key", backup);
  calls = [];
  globalThis.fetch = async (endpoint, options) => {
    assert.equal(options.headers.Authorization, endpoint === "/api/gemini" ? "Bearer fixture" : undefined);
    calls.push({
      endpoint,
      key: options.headers["x-goog-api-key"],
      body: JSON.parse(options.body),
    });
    const next = responses.shift();
    assert(next, "No unexpected extra request");
    if (next instanceof Error) throw next;
    return next;
  };
}
try {
  assert.equal(settings.getGeminiModel(), "gemini-4-hydrogen");
  settings.setGeminiModel("gemini-3.8-flash");
  assert.equal(
    settings.getGeminiModel(),
    "gemini-4-hydrogen",
    "Ignore obsolete manual model choices",
  );
  globalThis.__geminiFixture.checkEdits = true;
  arrange("", "", [success(), success(JSON.stringify({task1:{accepted:[],remaining_errors:[],model_answer_ok:false}}))]);
  const audited = await evaluate(input);
  assert.equal(audited.pedagogical.tasks.task1.corrections_checked,true);
  assert.equal(calls.length,2);
  assert.equal(calls[0].body.model,"gemini-4-hydrogen");
  assert.equal(calls[0].body.timeoutMs,110000);
  assert.equal(calls[0].body.attemptMs,55000);
  assert.equal(calls[1].body.timeoutMs,120_000);
  assert.equal(calls[1].body.model,"gemini-4-hydrogen");
  const verdict = () => success(JSON.stringify({ task1: { accepted: [], remaining_errors: [], model_answer_ok: true } }));
  const unavailable = () => new Response("{}", { status: 503, headers: { "X-TCF-Error-Source": "provider" } });
  arrange("", "", [success(), unavailable(), verdict()]);
  assert.equal((await evaluate(input)).pedagogical.tasks.task1.corrections_checked, true);
  assert.deepEqual(calls.map(call => call.body.model), ["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-3.6-flash"]);
  arrange("", "", [unavailable(), success(), verdict()]);
  assert.equal((await evaluate(input)).pedagogical.tasks.task1.corrections_checked, true);
  assert.deepEqual(calls.map(call => call.body.model), ["gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.6-flash"]);
  const nova = "global.amazon.nova-2-lite-v1:0";
  arrange("", "", [unavailable(), success(), verdict()]);
  const examFallback = await evaluate(input, undefined, nova);
  assert.equal(examFallback.requested_model, nova);
  assert.equal(examFallback.model, "gemini-4-hydrogen");
  assert.deepEqual(calls.map(call => call.body.model), [nova, "gemini-4-hydrogen", "gemini-4-hydrogen"]);
  delete globalThis.__geminiFixture.checkEdits;
  globalThis.__geminiEnv.VITE_GEMINI_MODEL = "gemini-3.5-flash-lite";
  assert.equal(settings.getGeminiModel(), "gemini-3.5-flash-lite");
  delete globalThis.__geminiEnv.VITE_GEMINI_MODEL;
  globalThis.__geminiEnv.VITE_GEMINI_MODEL = "gemini-3.1-flash-lite";
  assert.equal(settings.getGeminiModel(), "gemini-4-hydrogen");
  delete globalThis.__geminiEnv.VITE_GEMINI_MODEL;
  globalThis.__geminiEnv.VITE_GEMINI_MODEL = "gemini-4-hydrogen";
  arrange("", "", [503, 503].map(status => new Response("{}", { status })).concat(success()));
  assert.equal((await evaluate(input)).model, "gemini-3.8-flash");
  assert.deepEqual(calls.map(call => call.body.model), ["gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.8-flash"]);
  globalThis.__geminiEnv.VITE_GEMINI_MODEL = "gemini-4-hydrogen";
  assert.throws(() => settings.setGeminiModel("unknown-model"));
  for (const [primary, backup] of [
    ["", ""],
    ["stale-primary", "stale-backup"],
  ]) {
    arrange(primary, backup, [success()]);
    const result = await evaluate(input);
    assert.equal(result.model, "gemini-4-hydrogen");
    assert.equal(result.key_source, "primary");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].endpoint, "/api/gemini");
    assert.equal(
      calls[0].key,
      undefined,
      "Browser sends no provider credentials",
    );
    assert.equal(calls[0].body.model, "gemini-4-hydrogen");
    assert.equal(
      calls[0].body.request.generationConfig.responseMimeType,
      "application/json",
    );
    assert(!JSON.stringify(calls).includes("stale-"));
  }
  arrange("", "", [
    new Response(
      JSON.stringify({
        candidates: [
          { content: { parts: [{ text: "{}" }] }, finishReason: "STOP" },
        ],
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "X-TCF-Key-Source": "backup",
        },
      },
    ),
  ]);
  assert.equal((await evaluate(input)).key_source, "backup");
  arrange("", "", [
    new Response("{}", {
      status: 503,
      headers: {
        "X-TCF-Error": "server_not_configured",
        "X-TCF-No-Retry": "1",
      },
    }),
  ]);
  await assert.rejects(
    evaluate(input),
    /administrateur.*Aucune clé personnelle/,
  );
  assert.equal(
    calls.length,
    1,
    "Do not try every model for missing deployment configuration",
  );
  arrange("", "", [new Response("{}", { status: 401 })]);
  await assert.rejects(evaluate(input), /administrateur.*serveur/);
  arrange("", "", [
    new Response("<!doctype html>", {
      headers: { "Content-Type": "text/html" },
    }),
  ]);
  await assert.rejects(evaluate(input), /déploiement \/api\/gemini/);
  for (const status of [404, 429, 503]) {
    arrange("", "", [new Response("{}", { status }), success()]);
    assert.equal((await evaluate(input)).model, "gemini-3.6-flash");
    assert.deepEqual(
      calls.map((call) => call.endpoint),
      ["/api/gemini", "/api/gemini"],
    );
  }
  arrange(
    "",
    "",
    Array.from({ length: 4 }, () => new Response("{}", { status: 404 })),
  );
  await assert.rejects(evaluate(input), /gemini-3.5-flash-lite.*HTTP 404/);
  assert.equal(calls.length, 4);
  assert.deepEqual(
    calls.map((call) => call.body.model),
    ["gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
  );
  const providerTimeout = () => new Response("{}", {
    status: 504,
    headers: { "X-TCF-Error-Source": "provider", "X-TCF-Model-Unavailable": "1" },
  });
  const providerGatewayError = () => new Response("{}", {
    status: 502, headers: { "X-TCF-Error-Source": "provider" },
  });
  for (const key of [undefined, "explicit-diagnostic-key"]) {
    arrange("", "", [providerGatewayError(), success()]);
    assert.equal((await evaluate(input, key)).model, "gemini-3.6-flash");
    assert.equal(calls.length, 2);
  }
  arrange("", "", [new Response("Bad Gateway", { status: 502 })]);
  await assert.rejects(evaluate(input), /HTTP 502/);
  assert.equal(calls.length, 1, "An unmarked hosting 502 must not replay a review");
  arrange("", "", [providerTimeout(), success()]);
  assert.equal((await evaluate(input)).model, "gemini-3.6-flash");
  assert.equal(calls.length, 2);
  arrange("", "", Array.from({ length: 4 }, providerTimeout));
  await assert.rejects(evaluate(input), /gemini-3.5-flash-lite.*HTTP 504/);
  assert.equal(calls.length, 4, "Provider deadline fallback is bounded");
  for (const headers of [{}, { "Content-Type": "text/html" }]) {
    arrange("", "", [new Response("Gateway timeout", { status: 504, headers })]);
    await assert.rejects(evaluate(input), /délai dépassé.*aucun autre modèle/);
    assert.equal(calls.length, 1, "Hosting timeouts must not replay accepted work");
    assert.equal(globalThis.__reviewErrors.at(-1).code, "timeout");
  }
  arrange("", "", [providerTimeout(), success()]);
  assert.equal((await evaluate(input, "explicit-diagnostic-key")).model, "gemini-3.6-flash");
  assert.equal(calls.length, 2, "Direct provider deadlines can advance models");
  arrange("", "", [
    new Response("{}", { status: 502, headers: { "X-TCF-No-Retry": "1" } }),
  ]);
  await assert.rejects(evaluate(input), /aucun autre modèle/);
  assert.equal(calls.length, 1);
  arrange("", "", [new Error("Network interruption")]);
  await assert.rejects(evaluate(input), /Connexion Gemini/);
  assert.equal(calls.length, 1);
  assert(
    globalThis.__reviewErrors.some(
      (entry) =>
        entry.stage === "client_network" && entry.code === "network_error",
    ),
  );
  assert(
    globalThis.__reviewErrors.every(
      (entry) => !JSON.stringify(entry).includes("obsolete"),
    ),
  );
  arrange("", "", [success("bad-json")]);
  const oldError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(evaluate(input));
  } finally {
    console.error = oldError;
  }
  assert.equal(calls.length, 1);
  arrange("", "", [success('{"invalid":true}')]);
  await assert.rejects(evaluate(input), /Invalid evidence/);
  assert.equal(calls.length, 1);
  arrange("", "", [success("{}", "MAX_TOKENS")]);
  await assert.rejects(evaluate(input), /tronquée/);
  arrange("", "", [success("{}", "SAFETY")]);
  await assert.rejects(evaluate(input), /n’a pas pu évaluer/);
  arrange(
    "",
    "",
    Array.from(
      { length: 4 },
      () =>
        new Response("{}", { status: 429, headers: { "Retry-After": "120" } }),
    ),
  );
  await assert.rejects(evaluate(input), /Quota Gemini/);
  calls = [];
  await assert.rejects(evaluate(input), /Quota Gemini/);
  assert.equal(calls.length, 0, "Skip server/model cooldowns");
  arrange("", "", [success()]);
  await evaluate(input, "explicit-diagnostic-key");
  assert.equal(calls[0].key, "explicit-diagnostic-key");
  arrange("", "", []);
  let acceptedCache = 0, rejectedCache = 0;
  globalThis.__geminiFixture.queued = {
    payload: await success().json(), model: "gemini-3.5-flash-lite", keySource: "backup",
    acceptCache: () => { acceptedCache++; }, rejectCache: () => { rejectedCache++; },
  };
  const queuedReview = await evaluate(input);
  assert.equal(queuedReview.model, "gemini-3.5-flash-lite");
  assert.equal(queuedReview.requested_model, "gemini-4-hydrogen");
  assert.equal(queuedReview.key_source, "backup");
  assert.equal(calls.length, 0, "A completed background job must not call Gemini again");
  assert.equal(acceptedCache, 1);
  globalThis.__geminiFixture.queued.payload = await success('{"invalid":true}').json();
  await assert.rejects(evaluate(input), /Invalid evidence/, "Background output must still pass the evidence validator");
  assert.equal(acceptedCache, 1, "Invalid feedback must never acknowledge cache eligibility");
  assert.equal(rejectedCache, 1);
  delete globalThis.__geminiFixture.queued;
  console.log(
    "PASS: server reviews without browser keys, stale-key isolation, primary/backup metadata, deployment diagnostics, model fallback, cooldowns and no ambiguous replay.",
  );
} finally {
  Date.now = oldNow;
  globalThis.localStorage = oldStorage;
  globalThis.fetch = oldFetch;
  delete globalThis.__geminiFixture;
  delete globalThis.__geminiEnv;
  delete globalThis.__reviewErrors;
}
