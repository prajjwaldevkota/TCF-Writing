import assert from "node:assert/strict";
import { test, after } from "node:test";
import { readFileSync } from "node:fs";
import { compile, moduleUrl } from "./helpers/error-log-modules.mjs";
import { serverRuntime } from "./helpers/server-runtime.mjs";

const runtime = await serverRuntime();
after(runtime.cleanup);
const standalone = file => import(moduleUrl(compile(file)));
const { mergeProgress } = await standalone("src/utils/workspaceStorage.ts");
const { mergeSubmissions } = await standalone("src/utils/storage.ts");
const { revisionDiff } = await standalone("src/utils/revisionDiff.ts");
const { sessionElapsed } = await standalone("src/utils/practice.ts");
const { safeParseGeminiJson } = await standalone("src/services/aiJson.ts");
const { limitedBody } = await runtime.load("server/requestBody.js");
const { findOriginalExcerpt, validatePedagogicalAssessment } = await runtime.load("src/services/pedagogicalAssessment.js");
const { prepareReview } = await runtime.load("server/reviewSubmission.js");
const { MODEL_IDS, NOVA_MODEL, fallbackModels } = await runtime.load("server/geminiModels.js");
const { gradingAttemptMs } = await runtime.load("server/geminiRequest.js");
const { publicJob, publishJob, cacheFingerprint, attemptPlan } = await runtime.load("server/evaluationJobs.js");

function* strings(alphabet, length) {
  yield "";
  if (length > 0) {
    for (const prefix of strings(alphabet, length - 1)) {
      for (const symbol of alphabet) yield prefix + symbol;
    }
  }
}

test("1abd342: JSON repair preserves literal punctuation, escapes and French text", () => {
  for (const text of strings([",", "}", "]", '"', "\\", "\n", "é", "’", " "], 4)) {
    const value = { text };
    const json = JSON.stringify(value);
    assert.deepEqual(safeParseGeminiJson(json), value);
    assert.deepEqual(safeParseGeminiJson(json.slice(0, -1) + ",}"), value);
  }
});

test("8e28531: both originals can be reconstructed from every revision alignment", () => {
  const samples = [...strings(["é", " ", "!", "œ", "a"], 2)];
  for (const before of samples) for (const after of samples) {
    const spans = revisionDiff(before, after);
    const without = kind => spans.filter(s => s.change !== kind).map(s => s.text).join("");
    assert.equal(without("added"), before);
    assert.equal(without("removed"), after);
  }
});

test("d58939d: device deletions preserve independent remote additions for all three-item sets", () => {
  const key = "tcf_favorite_topics";
  const sets = Array.from({ length: 8 }, (_, mask) => ["A","B","C"].filter((_, i) => mask & (1 << i)));
  const snapshot = items => items.length ? { [key]: JSON.stringify(items) } : {};
  for (const base of sets) for (const local of sets) for (const remote of sets) {
    const intended = new Set([...remote.filter(x => !base.includes(x)), ...local.filter(x => !base.includes(x) || remote.includes(x))]);
    const result = mergeProgress(snapshot(base), snapshot(local), snapshot(remote));
    assert.deepEqual(new Set(JSON.parse(result[key] || "[]")), intended);
    assert.deepEqual(mergeProgress(snapshot(base), snapshot(local), result), result);
  }
});

test("6d4fad6: clock jumps never subtract already recorded writing time", () => {
  for (const runningSince of [null, 0, 1000, 100_000]) {
    for (const elapsedSeconds of [0, 1, 3599, 3600]) for (const now of [0, 999, 1001, 60000, 3600000]) {
      const extra = runningSince === null ? 0 : Math.floor(Math.max(now - runningSince, 0) / 1000);
      assert.equal(sessionElapsed({ runningSince, elapsedSeconds }, now), elapsedSeconds + extra);
    }
  }
});

test("3a934bd: every recovered quotation is an original span, including typographic variants", () => {
  for (const phrase of strings(["à", "é", "’", " ", "‐", "👋"], 3)) {
    const original = "« " + phrase + " ! »";
    const variant = original.normalize("NFC").replaceAll("’", "'").replaceAll("‐", "-");
    assert.equal(findOriginalExcerpt(original, variant), original);
    assert.equal(findOriginalExcerpt(original, "absent"), null);
  }
});

test("c33df89: request byte limits hold at every UTF-8 split", async () => {
  const text = "l’été à Montréal 👋";
  const bytes = new TextEncoder().encode(text);
  for (let split = 0; split <= bytes.length; split++) for (const offset of [-1,0,1]) {
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(bytes.slice(0,split));
      controller.enqueue(bytes.slice(split));
      controller.close();
    }});
    assert.equal(await limitedBody({ body, headers: new Headers() }, bytes.length + offset), offset < 0 ? null : text);
  }
});

test("124da40: all combinations of optional assessment lists normalize without phantom tasks", () => {
  const variants = [null, "", [], "point", [null,"point"], [{quote:"ici",explanation:"point"}]];
  for (const risks of variants) for (const priorities of variants) for (const limiting_evidence of variants) {
    const task1 = { risks, priorities, limiting_evidence, range:null, withholding_reason:"insufficient",
      feedback:"ok", communication_pass:"ok", language_pass:"ok", domains:{linguistic:"ok",pragmatic:"ok",sociolinguistic:"ok"},mistakes:[] };
    const result = { answers:{task1:"bonjour"}, combination:{tasks:{task1:{instruction:"inviter",minWords:1,maxWords:10}}} };
    const review = validatePedagogicalAssessment({feedback_language:"fr",tasks:{task1,task2:null,task3:null}},["task1"],result);
    assert.deepEqual(Object.keys(review.tasks),["task1"]);
    for (const field of ["priorities","limiting_evidence","risks"]) assert(task1[field].every(item=>typeof item === "string"));
  }
});

test("dc91bdd: status reads never expose inputs, credentials or private server output", () => {
  for (const status of ["queued","running","failed","retrying","completed"]) for (const serverReview of [true,false]) {
    const job = publicJob({status,input:"private",token_hash:"private",lease_token:"private",response:{serverReview}});
    assert(!JSON.stringify(job).includes("private"));
    assert.equal(job.response !== null, status === "completed" && !serverReview);
  }
});

test("Nova requires admin opt-in and a mock exam or a single practice task", () => {
  const keys = ["task1","task2","task3"];
  for (let mask=0; mask<8; mask++) for (const admin of [true,false]) for (const useNova of [true,false,"true",1,null]) {
    const practiceTasks = mask ? keys.filter((_,i) => mask & (1 << i)) : null;
    const review = prepareReview({year:"2026",month:"Août",combinationNumber:1,answers:{task1:"a",task2:"b",task3:"c"},language:"fr",practiceTasks,useNova},undefined,admin);
    const allowed = admin && useNova === true && (practiceTasks === null || practiceTasks.length === 1);
    assert.equal(review.model === NOVA_MODEL, allowed && practiceTasks === null);
    assert.equal(review.submission.useNova, allowed ? true : undefined);
  }
});

test("2732c80: cache identity ignores field order but includes complete writing and rubric", () => {
  for (const text of strings(["é","’","a"],3)) {
    const key = cacheFingerprint("model",{text,b:1},"v1");
    assert.equal(key,cacheFingerprint("model",{b:1,text},"v1"));
    assert.notEqual(key,cacheFingerprint("model",{b:1,text},"v2"));
    assert.notEqual(key,cacheFingerprint("model",{b:1,text:text+"!"},"v1"));
    const saved = {id:"1", answers:{task1:text}, aiEvaluation:{created_at:"2026-01-01"}};
    const changed = {id:"1", answers:{task1:text+"!"}};
    assert.equal(mergeSubmissions([changed],[saved])[0].aiEvaluation,undefined);
    const duplicate = {id:"1",answers:{task1:text}};
    assert.deepEqual(mergeSubmissions([Object.freeze(duplicate)],[saved])[0].aiEvaluation,saved.aiEvaluation);
  }
});

test("763eba4, 72b1a33, b685175: bounded attempts, unique credentials and retired model migration", () => {
  for (const initial of [...MODEL_IDS, "gemini-3.1-flash-lite", NOVA_MODEL]) {
    const models = fallbackModels(initial);
    assert.equal(new Set(models).size, models.length);
    assert(!models.includes("gemini-3.1-flash-lite"));
    for (const single of [true,false]) assert(gradingAttemptMs(initial,single) > 0 && gradingAttemptMs(initial,single) <= 120000);
    for (const backup of ["a","b"]) {
      process.env.GEMINI_API_KEY = "a";
      process.env.GEMINI_BACKUP_KEY = backup;
      const plan = attemptPlan(initial);
      assert.equal(new Set(plan.map(item => item.model + ":" + item.value)).size,plan.length);
    }
  }
});

test("92997d0: deployment glob includes every runtime data dependency", () => {
  const config = JSON.parse(readFileSync("vercel.json","utf8")).functions["api/**/*.ts"];
  assert.equal(typeof config.includeFiles,"string");
  for (const file of ["src/data/questions.json","docs/tcf-writing-evaluation-guide.md"]) assert(config.includeFiles.includes(file));
  assert(config.maxDuration >= 280);
});

test("21d2563: regional fallback only follows an explicit region mismatch, preserving job identity", async () => {
  Object.assign(process.env,{SUPABASE_URL:"https://db.example",SUPABASE_SERVICE_ROLE_KEY:"fixture",
    QSTASH_TOKEN:"fixture", EVALUATION_WORKER_SECRET:"x".repeat(32), EVALUATION_PUBLIC_URL:"https://app.example"});
  const original = globalThis.fetch;
  try {
    for (const status of [400,401,404,429,500,503]) for (const mismatch of [true,false]) for (const regional of [true,false]) {
      process.env.QSTASH_URL = regional ? "https://qstash-us-east-1.upstash.io" : "https://qstash.upstash.io";
      const calls = [];
      globalThis.fetch = async (url, options) => {
        calls.push(url);
        assert.deepEqual(JSON.parse(options.body),{id:"job"});
        assert.equal(options.headers["Upstash-Deduplication-Id"],"job");
        return calls.length === 1 ? new Response(mismatch ? "not found in this region" : "other",{status}) : Response.json({messageId:"ok"});
      };
      if (status===404 && mismatch && !regional) {
        assert.equal(await publishJob("job"),"ok");
        assert.match(calls[1],/^https:\/\/qstash-us-east-1\.upstash\.io\//);
      } else {
        await assert.rejects(publishJob("job"),/queue_publish_failed/);
        assert.equal(calls.length,1);
      }
    }
  } finally { globalThis.fetch = original; }
});

test("f0f2b01, 56794d1: verifier outages and invalid indexes preserve suggestions without certifying them", async () => {
  const { verifyCorrections } = await runtime.load("src/services/correctionVerification.js");
  const result = { answers: { task1: "je mange" }, combination: { tasks: { task1: {} } } };
  for (const accepted of [null, [], [0], [1], [0,1], [1,0], [0,0], [-1], [2], [0.5], ["0"]]) {
    for (const residual of ["invented", "je", "nous"]) {
      const proposals = [
        { original_text: "je", corrected_text: "nous" },
        { original_text: "mange", corrected_text: "mangeons" },
      ];
      const task1 = { mistakes: proposals, model_answer: "exemple" };
      await verifyCorrections({ tasks: { task1 } }, result, ["task1"], async () => {
        if (accepted === null) throw new Error("unavailable");
        return { task1: { accepted, remaining_errors: [residual], model_answer_ok: true } };
      });
      const valid = ["[]","[0]","[1]","[0,1]","[1,0]"].includes(JSON.stringify(accepted));
      assert.equal(task1.corrections_checked, valid);
      assert.deepEqual(task1.mistakes, proposals.filter((_, i) => valid && accepted.includes(i)));
      if (!valid) {
        assert.deepEqual(task1.suggested_corrections, proposals);
        assert.equal(task1.model_answer, "");
      } else if (accepted.length === 2) {
        assert.equal(!!task1.corrections_incomplete, residual === "nous");
      }
    }
  }
});
