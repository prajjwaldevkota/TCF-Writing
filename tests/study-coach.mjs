import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";


const bundle = await build({entryPoints:["src/utils/studyCoach.ts"], bundle:true, format:"esm", write:false});
const { studyCoach, dailyPlan } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const combination = { tasks: {
  task1: { instruction: "Message" },
  task2: { instruction: "Récit" },
  task3: { instruction: "Comparaison", document1: "Pour", document2: "Contre" },
} };
const mistake = {kind:"error",error_type:"Accord", original_text:"il vont", corrected_text:"ils vont"};
function review(day, lower = 7) {
  return {
    id: String(day), createdAt: new Date(2026,2,day).toISOString(), combination,
    answers:{task1:"Bonjour",task2:"Demain il vont sortir",task3:"Mon avis"},
    aiEvaluation:{pedagogical:{mock_projection:{lower,upper:lower+1},
      tasks:{task2:{corrections_checked:true,mistakes:[mistake,mistake]}}}},
  };
}
test("Readiness counts only eligible, distinct, recent mock ranges", () => {
  const rows = Array.from({length:12},(_,i)=>review(i+1, i === 11 ? 6 : i === 10 ? 5 : 7));
  const invalid = review(15);
  invalid.answers.task1 = "";
  const partial = review(16);
  partial.aiEvaluation.evaluated_tasks = ["task1"];
  assert.equal(studyCoach([partial]).mocks.length, 0);
  const result = studyCoach([...rows, rows[11], {...review(13),isPracticeMode:true}, review(14,10), invalid]);
  assert.equal(result.mocks.length,10);
  assert.deepEqual(result.mocks.slice(0,3).map(m=>m.band),["overlap","below","met"]);
  assert.equal(result.mocks.at(-1).result.id,"3");
  assert.equal(studyCoach([]).mocks.length,0);
});
test("Recurring patterns need two verified submissions with source evidence", () => {
  const unverified = review(3);
  unverified.aiEvaluation.pedagogical.tasks.task2.corrections_incomplete = true;
  const absent = review(4);
  absent.answers.task2 = "Autre texte";
  const suggestion = review(5);
  suggestion.aiEvaluation.pedagogical.tasks.task2.mistakes = [{...mistake,kind:"improvement"}];
  const rows = [review(1), unverified, absent, suggestion];
  assert.equal(studyCoach(rows).recurring.length,0);
  const {recurring,priority} = studyCoach([...rows, review(6)]);
  assert.equal(recurring[0].sessions.size,2);
  assert.equal(priority[0],"task2");
  assert.deepEqual(dailyPlan(priority,30,true,true,null), {task:"task2",drill:true,phrases:true});
  assert.equal(dailyPlan(priority,15,true,true,3).task,"task1");
  assert.equal(dailyPlan(priority,60,true,true,3).task,"exam");
});
