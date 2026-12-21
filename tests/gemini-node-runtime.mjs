import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import ts from "typescript";

// Import real emitted files with Node's ESM resolver. The data-URL fixtures in
// other tests replace imports and cannot catch FUNCTION_INVOCATION_FAILED.
const output = await mkdtemp(path.join(tmpdir(), "tcf-node-runtime-"));
const oldFetch = globalThis.fetch;
const oldKey = process.env.GEMINI_API_KEY;
try {
  await writeFile(path.join(output, "package.json"), '{"type":"module"}');
  const program = ts.createProgram(["api/gemini.ts", "api/error-logs.ts", "api/evaluate.ts", "api/evaluation-worker.ts"], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    rootDir: process.cwd(),
    outDir: output,
    strict: true,
    skipLibCheck: true,
    types: ["node"],
    noEmitOnError: true,
  });
  const result = program.emit();
  const diagnostics = [...ts.getPreEmitDiagnostics(program), ...result.diagnostics];
  assert.equal(
    diagnostics.length,
    0,
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: (file) => file,
      getCurrentDirectory: () => process.cwd(),
      getNewLine: () => "\n",
    }),
  );
  const { default: entry, config } = await import(
    pathToFileURL(path.join(output, "api/gemini.js")).href
  );
  assert.equal(typeof entry.fetch, "function");
  assert.equal(config.runtime, undefined, "Use the default Node.js runtime");
  const deployment = JSON.parse(await readFile("vercel.json", "utf8"));
  assert.equal(config.maxDuration, 300);
  assert.equal(deployment.functions["api/**/*.ts"].maxDuration, 300);

  process.env.GEMINI_API_KEY = "runtime-test-key";
  process.env.SUPABASE_URL = "https://auth.example";
  process.env.VITE_SUPABASE_ANON_KEY = "public-fixture";
  let calls = 0;
  const usage = [];
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-fixture";
  const tasks = { task1: { feedback:"Bilan", communication_pass:"Lisible",language_pass:"Simple",
    task_fulfilment_audit:[{requirement:"Inviter",met:true,finding:"Compris"}],syntactic_and_lexical_inventory:{structures:[],recurrent_errors:[]},
    domains:{linguistic:"Simple",pragmatic:"Clair",sociolinguistic:"Adapté"},level_evidence:[],priorities:[],risks:[],mistakes:[],withholding_reason:"Échantillon trop court.",range:null } };
  const submission = {year:"2026",month:"Août",combinationNumber:1,language:"fr",practiceTasks:["task1"],answers:{task1:"Bonjour",task2:"",task3:""}};
  const post = (body, authorization="Bearer fixture") => entry.fetch(new Request("https://fixture/api/gemini",{
    method:"POST",headers:{Authorization:authorization},body:JSON.stringify(body)}));

  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://auth.example/rest/v1/evaluation_jobs")) return Response.json([]);
    if (url === "https://auth.example/auth/v1/user") return Response.json({ id: "fixture" });
    if (url === "https://auth.example/rest/v1/rpc/record_ai_usage") {
      usage.push(JSON.parse(options.body));
      return new Response(null, {status: usage.length === 3 ? 503 : 204});
    }
    calls++;
    assert.match(url, /generativelanguage\.googleapis\.com/);
    // Exercise the Web entry point while no response is available for >25s.
    if (calls === 1) {
      assert.match(options.body,/EXECUTION CONTRACT/);
      await delay(26_000, undefined, { signal: options.signal });
    }
    const data = calls === 1 ? {feedback_language:"fr",tasks} : {task1:{accepted:[],remaining_errors:[],model_answer_ok:false}};
    return new Response(JSON.stringify({usageMetadata:{promptTokenCount:100,cachedContentTokenCount:20,candidatesTokenCount:10,thoughtsTokenCount:2,totalTokenCount:112},candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(data)}]}}]}), {
      headers: { "Content-Type": "application/json" },
    });
  };
  assert.equal((await post({submission},"")).status,401);
  assert.equal((await post({submission,model:"gemini-helium",request:{contents:[]}})).status,400);
  assert.equal((await post({submission:{...submission,combinationNumber:-1}})).status,400);
  assert.equal(calls,0);
  const response = await post({submission});
  assert.equal(response.status,200);
  const review = await response.json();
  assert.equal(review.pedagogical.tasks.task1.corrections_checked,true);
  assert.equal(review.model,"gemini-helium");
  assert.equal(calls,2);
  // A completed queued grade uses the saved output for verification. The browser supplies no provider fields.
  const job = { id: randomUUID(), token: randomUUID() };
  const savedGrade = {serverReview:true,candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({feedback_language:"fr",tasks})}]}}]};
  const upstream = globalThis.fetch;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-fixture";
  globalThis.fetch = async (url, options) => String(url).includes("/rest/v1/evaluation_jobs?")
    ? Response.json([{id:job.id,user_id:"fixture",token_hash:createHash("sha256").update(job.token).digest("hex"),
      status:"completed", response:savedGrade, model:"gemini-helium",
      input:{model:"gemini-helium",submission}}])
    : upstream(url, options);
  assert.equal((await post({submission,job:{...job,token:randomUUID()}})).status,404);
  assert.equal((await post({submission:{...submission,language:"en"},job})).status,409);
  assert.equal((await post({submission,job})).status,200);
  assert.deepEqual(usage.map(u => u.p_stage), ["grading","verification","verification"]);
  assert.deepEqual(usage[0], {p_model:"gemini-helium",p_key:"primary",p_stage:"grading",p_status:200,
    p_input:100,p_output:10,p_thinking:2,p_total:112});
  assert.equal(calls,3,"Queued completion calls only the correction verifier");
  console.log("PASS: native Node ESM imports, Web fetch entry point, 300s configuration, and a mocked provider response after 26s.");
} finally {
  globalThis.fetch = oldFetch;
  if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = oldKey;
  await rm(output, { recursive: true, force: true });
}
