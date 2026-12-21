import assert from "node:assert/strict";
import { compile, moduleUrl } from "./helpers/error-log-modules.mjs";

const calls = [];
let job = null;
let authOwner = "owner";
let accepted = 0;
let rejected = 0;
globalThis.__reviewClient = {
  supabase: {auth:{getSession:async()=>({data:{session:{user:{id:authOwner},access_token:"session"}}})}},
  queueEvaluation: async input => {
    assert.deepEqual(input.request, submission);
    return job;
  },
  createLogRequestId:()=> "test-request",
};
const { requestReview } = await import(moduleUrl(
  "const RUBRIC_VERSION = 'test'; const {supabase,queueEvaluation,createLogRequestId}=globalThis.__reviewClient;\n" +
  compile("src/services/geminiEvaluator.ts").replace(/^import .*;\n/gm,""),
));
const submission = {year:"2026",month:"Août",combinationNumber:1,practiceTasks:null,language:"en",
  answers:{task1:"Bonjour",task2:"",task3:""}};
const result = {id:"saved-submission"};
const run = () => requestReview(result,submission,"fingerprint",false,"owner");
const actualFetch = globalThis.fetch;
try {
  let status = 200;
  globalThis.fetch = async (path, options) => {
    assert.equal(path,"/api/gemini");
    assert.equal(options.headers.Authorization,"Bearer session");
    calls.push(JSON.parse(options.body));
    return Response.json({id:"review"}, {status});
  };
  assert.equal((await run()).review.id,"review");
  assert.deepEqual(calls[0],{submission});
  job = {job:{id:"job",token:"capability"},acceptCache:()=>accepted++,rejectCache:()=>rejected++};
  const verified = await run();
  assert.equal(verified.review.id,"review");
  assert.equal(accepted,0);
  await verified.afterSave();
  assert.deepEqual(calls[1],{submission,job:job.job});
  assert.equal(accepted,1);
  status = 422;
  await assert.rejects(run);
  assert.equal(rejected,1);
  authOwner = "different";
  await assert.rejects(run,/Sign in/);
  assert.equal(calls.length,3);
  authOwner = "owner";
  job = null;
  status = 200;
  await requestReview(result,submission,"fingerprint",true,"owner");
  assert.deepEqual(calls.at(-1),{submission,force:true});
} finally {
  globalThis.fetch=actualFetch;
  delete globalThis.__reviewClient;
}
