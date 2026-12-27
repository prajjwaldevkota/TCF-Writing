import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const url = (source) => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const compile = (file) => ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText;
const storage = await import(url(compile('src/utils/storage.ts')));
const wordCount = url(compile('src/utils/wordCount.ts'));
const pedagogical = await import(url(compile('src/services/pedagogicalAssessment.ts').replace("'../utils/wordCount.js'", JSON.stringify(wordCount))));
const {countFrenchWords, taskWordCount} = await import(wordCount);

const answers = {task1:'Bonjour voici une réponse pour mes amis.',task2:'',task3:''};
const evaluation = (score, date='2026-11-11T00:00:00Z') => ({overall_score:score, created_at:date});
const submission = {id:'same',year:'2026',month:'Janvier',timeUsedSeconds:20,combination:{combinationNumber:1},answers};
assert.equal(storage.mergeSubmissions([{...submission}], [{...submission, aiEvaluation:evaluation(11)}])[0].aiEvaluation.overall_score, 11);
assert.equal(storage.mergeSubmissions([{...submission, aiEvaluation:evaluation(12,'2026-11-12T00:00:00Z')}], [{...submission, aiEvaluation:evaluation(11)}])[0].aiEvaluation.overall_score, 12);
assert.equal(storage.mergeSubmissions([{...submission}], [{...submission, answers:{...answers,task1:'Different answer'}, aiEvaluation:evaluation(11)}])[0].aiEvaluation, undefined);
const long = 'a'.repeat(60);
assert.equal(storage.mergeSubmissions([{...submission, id:'one', answers:{...answers,task1:long+' one'}}], [{...submission,id:'two',answers:{...answers,task1:long+' two'}}]).length, 2);

const task = () => ({level_evidence:[{quote:'Bonjour',domain:'linguistic',explanation:'Evidence.'},{quote:'réponse',domain:'pragmatic',explanation:'Evidence.'}],range:{lower:'B1',upper:'B2'}, withholding_reason:'', communication_pass:'Communicates purpose.',language_pass:'Recurring agreement errors.',domains:{linguistic:'Some agreement errors.',pragmatic:'Clear purpose.',sociolinguistic:'Appropriate tone.'},limiting_evidence:['Errors recur.'],priorities:['Review agreements.'],risks:[],source_checks:null,feedback:'Useful feedback.',mistakes:[]});
const payload = () => ({feedback_language:'en', tasks:{task1:task()}});
const full = {...submission,combination:{tasks:{task1:{instruction:'Invite a friend',minWords:60,maxWords:120},task3:{instruction:'Compare the sources',minWords:120,maxWords:180}}}};
assert.equal(countFrenchWords("l’ami aujourd’hui porte-monnaie"),3);
assert.equal(countFrenchWords('bonjour,monde !'),1);
assert.equal(countFrenchWords('bonjour,monde !', true),2);
assert.equal(countFrenchWords('   '),0);
assert.equal(countFrenchWords('un\ndeux\ttrois'),3);
const validated=pedagogical.validatePedagogicalAssessment(payload(),['task1'],full);
assert.deepEqual(validated.tasks.task1.range,{lower:'B1',upper:'B2'});
const {taskGrade} = await import(url(compile('src/utils/taskGrade.ts')));
const singleReview = {pedagogical: validated};
assert.equal(taskGrade(singleReview, 'task1'), 'B1–B2');
validated.tasks.task1.best_estimate = 'B2';
assert.equal(taskGrade(singleReview, 'task1'), 'B2');
assert.equal(taskGrade(singleReview, 'task2'), null);
assert.ok(validated.tasks.task1.risks.some(r=>r.includes('Word count')));
const missing = {feedback_language:'en',tasks:{task3:task()}};
const sourceResult=pedagogical.validatePedagogicalAssessment(missing,['task3'],{...full,answers:{...answers,task3:'Je compare ici les deux points de vue.'}});
assert.equal(sourceResult.tasks.task3.range,null);
assert.match(sourceResult.tasks.task3.withholding_reason,/both documents/);
const blank=pedagogical.validatePedagogicalAssessment(payload(),['task1'],{...full,answers:{...answers,task1:''}});
assert.equal(blank.tasks.task1.range,null);
for(const mutate of [p=>p.overall_score=11,p=>p.tasks.task1.score=11,p=>p.tasks.task1.priorities=Array(6).fill('priority'),p=>p.tasks.task1.range={lower:'C1',upper:'B1'},p=>delete p.tasks.task1.domains,p=>p.tasks.task2=task()]) {
 const p=payload();mutate(p);assert.throws(()=>pedagogical.validatePedagogicalAssessment(p,['task1'],full));
}
assert.throws(()=>pedagogical.validatePedagogicalAssessment({feedback_language:'en',tasks:{task3:task()}},['task3'],{...full,combination:{tasks:{...full.combination.tasks,task3:{...full.combination.tasks.task3,document1:'One',document2:'Two'}}},answers:{...answers,task3:'Bonjour, je compare les points de vue.'}}));
console.log('PASS: persistence, exact-answer deduplication, space-delimited count, task-only ranges, missing-source and blank withholding, numeric-score rejection, priority limit, correction evidence and source-check validation.');
const repeated=(n)=>Array(n).fill('mot').join(' ');
assert.deepEqual(taskWordCount(repeated(56)+' !',60,120),{word_count:56,whitespace_count:57,borderline:true});
assert.equal(taskWordCount(repeated(116),60,120).borderline,false);
assert.equal(taskWordCount(repeated(123),60,120).borderline,true);
const complete={...full,isPracticeMode:false,answers:{task1:repeated(60),task2:repeated(120),task3:repeated(120)},combination:{tasks:{task1:{instruction:'Message',minWords:60,maxWords:120},task2:{instruction:'Récit',minWords:120,maxWords:150},task3:{instruction:'Compare',document1:'One source',document2:'Another source',minWords:120,maxWords:180}}}};
const all=['task1','task2','task3'];
assert.equal(pedagogical.mockProjectionEligibility(complete,all).eligible,true);
assert.equal(pedagogical.mockProjectionEligibility({...complete, answers:{...complete.answers,task1:repeated(59)+' !'}},all).eligible,true);
assert.equal(pedagogical.mockProjectionEligibility({...complete,isPracticeMode:true},all).eligible,false);
assert.equal(pedagogical.mockProjectionEligibility({...complete,answers:{...complete.answers,task2:''}},all).eligible,false);
const projectedTask=()=>({...task(),level_evidence:[{quote:'mot mot',domain:'linguistic',explanation:'Evidence.'},{quote:'mot',domain:'pragmatic',explanation:'Evidence.'}]});
const projection=()=>({feedback_language:'en',mock_projection:{lower:6,upper:8,rationale:'Evidence across all three tasks.'},tasks:{task1:projectedTask(),task2:projectedTask(),task3:{...projectedTask(),source_checks:{document1:'One',document2:'Two',comparison:'Compared',reformulation:'Reformulated'}}}});
assert.deepEqual(pedagogical.validatePedagogicalAssessment(projection(),all,complete).mock_projection,{lower:6,upper:8,rationale:'Evidence across all three tasks.'});
assert.equal(pedagogical.validatePedagogicalAssessment(projection(),all,{...complete,isPracticeMode:true}).mock_projection,null);
for(const invalid of [{lower:7,upper:7,rationale:'x'},{lower:8,upper:6,rationale:'x'},{lower:7.5,upper:9,rationale:'x'},{lower:2,upper:8,rationale:'x'},{lower:6,upper:11,rationale:'x'},{lower:6,upper:8,rationale:''}]){const p=projection();p.mock_projection=invalid;assert.throws(()=>pedagogical.validatePedagogicalAssessment(p,all,complete));}
console.log('PASS: full-mock eligibility, isolated/practice/incomplete withholding, bounded NCLC intervals and required rationale.');

for (const modify of [p=>p.tasks.task1.dimension_scores=[{dimension:'grammar_accuracy',score:4}],p=>p.overall_indicative_score=11]) { const p=payload();modify(p);assert.throws(()=>pedagogical.validatePedagogicalAssessment(p,['task1'],full)); }
const missingPrompt=pedagogical.validatePedagogicalAssessment(payload(),['task1'],{...full,combination:{tasks:{...full.combination.tasks,task1:{...full.combination.tasks.task1,instruction:''}}}});assert.equal(missingPrompt.tasks.task1.range,null);
const badModel=payload();badModel.tasks.task1.model_answer='short';const checkedModel=pedagogical.validatePedagogicalAssessment(badModel,['task1'],full);assert.equal(checkedModel.tasks.task1.model_answer,'');assert.ok(checkedModel.tasks.task1.model_answer_warning);
console.log('PASS: quoted level evidence, missing-prompt withholding, rejected weighted points, and example word limits.');

assert.equal(pedagogical.findOriginalExcerpt("dix-neuf heures chez l'ami",'dix‑neuf heures chez l’ami'),"dix-neuf heures chez l'ami");
assert.equal(pedagogical.findOriginalExcerpt('bonjour  mon ami','bonjour mon ami'),'bonjour  mon ami');
assert.equal(pedagogical.findOriginalExcerpt('bonjour mon ami','bonjour votre ami'),null);
console.log('PASS: harmless typography resolves to exact original text; invented wording stays rejected.');

const unverified=payload();unverified.tasks.task1.mistakes=[{category:'Grammaire',original_text:'invented excerpt',corrected_text:'x',explanation:'y'},{category:'Grammaire',original_text:'Bonjour',corrected_text:'Salut',explanation:'Fixture correction.'},null,{original_text:'réponse'}];
const retained=pedagogical.validatePedagogicalAssessment(unverified,['task1'],full);
assert.equal(retained.tasks.task1.mistakes.length,1);assert.equal(retained.tasks.task1.mistakes[0].original_text,'Bonjour');assert.equal(retained.tasks.task1.omitted_corrections,3);assert.equal(retained.tasks.task1.corrections_incomplete,true);assert.ok(retained.tasks.task1.validation_warnings.length);assert.deepEqual(retained.tasks.task1.range,{lower:'B1',upper:'B2'});
const noQuotes=payload();noQuotes.tasks.task1.level_evidence[0].quote='not in response';const withheld=pedagogical.validatePedagogicalAssessment(noQuotes,['task1'],full);assert.equal(withheld.tasks.task1.range,null);assert.equal(withheld.tasks.task1.mistakes.length,0);
const badProjection=projection();badProjection.tasks.task1.level_evidence=[];assert.ok(pedagogical.validatePedagogicalAssessment(badProjection,all,complete).mock_projection);
const missingCorrections=payload();missingCorrections.tasks.task1.mistakes=null;assert.equal(pedagogical.validatePedagogicalAssessment(missingCorrections,['task1'],full).tasks.task1.corrections_incomplete,true);
assert.equal(pedagogical.findOriginalExcerpt("j'ai re\u0301pondu",'j’ai répondu'),"j'ai re\u0301pondu");
assert.equal(pedagogical.findOriginalExcerpt('bonjour mon ami','bonjour mon frère'),null);
const singleTaskRewrite=payload();
singleTaskRewrite.tasks.task1.limiting_evidence=[{quote:'Bonjour',explanation:'Simple opening.'},{text:'Limited connector range.'},null,''];
singleTaskRewrite.tasks.task1.priorities=[{priority:'Vary connectors.'}];
singleTaskRewrite.tasks.task1.risks=null;
singleTaskRewrite.tasks.task2=null;
const normalizedSingle=pedagogical.validatePedagogicalAssessment(singleTaskRewrite,['task1'],full);
assert.deepEqual(normalizedSingle.tasks.task1.limiting_evidence,['« Bonjour » — Simple opening.','Limited connector range.']);
assert.deepEqual(normalizedSingle.tasks.task1.priorities,['Vary connectors.']);
assert.equal(normalizedSingle.tasks.task2,undefined);
console.log('PASS: unverified corrections omitted with warnings, verified feedback retained, unsupported task levels withheld, and Unicode-equivalent excerpts matched.');
const diagnosed = payload();
diagnosed.tasks.task1.task_fulfilment_audit = [{requirement:'Invite a friend',met:true,finding:'Addresses the recipient.'}];
diagnosed.tasks.task1.syntactic_and_lexical_inventory = {structures:['Direct address'],recurrent_errors:[]};
assert.doesNotThrow(() => pedagogical.validatePedagogicalAssessment(diagnosed,['task1'],full,true));
assert.throws(() => pedagogical.validatePedagogicalAssessment(payload(),['task1'],full,true), /audit/);
diagnosed.tasks.task1.syntactic_and_lexical_inventory.recurrent_errors = [null];
assert.throws(() => pedagogical.validatePedagogicalAssessment(diagnosed,['task1'],full,true), /inventory/);
const noInventory = payload();
noInventory.tasks.task1.task_fulfilment_audit = [{requirement:'Invite a friend',met:true,finding:'Addresses the recipient.'}];
noInventory.tasks.task1.best_estimate = 'C1';
noInventory.tasks.task1.range = { lower: 'B2', upper: 'C1' };
noInventory.tasks.task1.domain_levels = { pragmatic: 'B1', sociolinguistic: 'B2', linguistic: 'C1' };
noInventory.tasks.task1.level_evidence = [
  { quote: 'voici une réponse', domain: 'pragmatic', explanation: 'Clear purpose.' },
  { quote: 'pour mes amis', domain: 'linguistic', explanation: 'Correct prepositional phrase.' },
];
const feiChecked = pedagogical.validatePedagogicalAssessment(noInventory, ['task1'], full, true, 'gemini-helium');
assert.deepEqual(feiChecked.tasks.task1.range, { lower: 'B2', upper: 'B2' }, 'FEI guardrail caps overall level to at most 1 band above weakest core pillar');
assert.equal(feiChecked.tasks.task1.best_estimate, 'B2');

const firstView = 'Le quartier devrait conserver son marché du samedi matin.';
const secondView = 'Les habitants préfèrent maintenant les petits commerces de proximité.';
const original = 'Je comprends cette préférence. Pourtant le marché réunit davantage de voisins.';
function reviewSourceUse(answer, quotes) {
  const input = structuredClone(complete);
  input.answers.task3 = answer;
  Object.assign(input.combination.tasks.task3, {document1:firstView, document2:secondView});
  const assessment = projection();
  assessment.tasks.task3.level_evidence = quotes.map(quote => ({quote, domain:'pragmatic', explanation:'Evidence.'}));
  return pedagogical.validatePedagogicalAssessment(assessment, all, input);
}
const borrowed = reviewSourceUse(firstView, ['quartier','marché']);
assert.equal(borrowed.tasks.task3.range,null);
assert.match(borrowed.tasks.task3.withholding_reason,/supplied wording/);
const mixed = reviewSourceUse([firstView, secondView, original].join(' '), [firstView, secondView, 'Je comprends cette préférence.']);
assert.equal(mixed.tasks.task3.range,null);
assert.equal(mixed.tasks.task3.level_evidence.length,1);
const supported = reviewSourceUse(firstView+' '+original, [firstView, 'Je comprends cette préférence.', 'le marché réunit davantage de voisins.']);
assert.deepEqual(supported.tasks.task3.range,{lower:'B1',upper:'B2'});
assert.equal(supported.tasks.task3.level_evidence.length,2);

assert.equal(reviewSourceUse(firstView+' '+secondView, ['quartier','habitants']).tasks.task3.range,null);

globalThis.__pedagogical = pedagogical;
const {verifyCorrections} = await import(url(compile('src/services/correctionVerification.ts')
  .replace(/import .* from '.\/pedagogicalAssessment.js';/, 'const { LEVELS, findFreeSpan, findOriginalExcerpt, normalizeErrorType } = globalThis.__pedagogical;')));
delete globalThis.__pedagogical;
const diagnostic = () => {
  const raw = payload();
  const task = raw.tasks.task1;
  task.task_fulfilment_audit = [{requirement:'Invite',met:true,finding:'Addressed.'}];
  task.syntactic_and_lexical_inventory = {structures:[],recurrent_errors:[]};
  task.best_estimate = 'B1';
  task.level_evidence[0].quote = 'voici une réponse';
  task.level_evidence[1].quote = 'pour mes amis';
  const proposal = (original_text, corrected_text, kind='error') =>
    ({kind, severity:'minor',category:'Grammaire',error_type:'fixture',original_text,corrected_text,explanation:'Fixture.'});
  task.mistakes = [proposal('Bonjour','Salut','improvement'),proposal('réponse','lettre'),proposal('amis','amis'),proposal('mes amis','mes amis proches','improvement'),proposal('pour mes','à mes')];
  task.priorities = ['Bonjour','réponse','not in answer'].map(quote=>({quote,drill:'Practice '+quote,error_type:'fixture'}));
  return raw;
};
const checked = () => pedagogical.validatePedagogicalAssessment(diagnostic(),['task1'],full,true,'gemini-4-hydrogen');
assert.equal(checked().tasks.task1.mistakes.length,3);
assert.equal(checked().tasks.task1.priority_evidence.length,2);
assert.equal(pedagogical.validatePedagogicalAssessment(diagnostic(),['task1'],full,true,'gemini-3.5-flash-lite').tasks.task1.range,null);
const vague=diagnostic();vague.tasks.task1.range.upper='C1';
assert.equal(pedagogical.validatePedagogicalAssessment(vague,['task1'],full,true).tasks.task1.range,null);
const outside=diagnostic();outside.tasks.task1.best_estimate='C2';
assert.equal(pedagogical.validatePedagogicalAssessment(outside,['task1'],full,true).tasks.task1.best_estimate,null);
const wide=projection();wide.mock_projection.upper=10;
for (const mock_projection of [wide.mock_projection, null, undefined]) {
  assert.throws(() => pedagogical.validatePedagogicalAssessment({...projection(),mock_projection},all,complete), /Invalid NCLC/);
}
const audited=checked();
const revisions=[];
await verifyCorrections(audited,full,['task1'],async req=>{
  const {task1} = JSON.parse(req.contents[0].parts[0].text);
  assert.equal(task1.best_estimate, undefined);
  assert.equal(task1.range, undefined);
  revisions.push(task1.original);
  return {task1:{accepted:[0],remaining_errors:['mes amis proches.'],model_answer_ok:false}};
});
assert.deepEqual(revisions,[full.answers.task1], 'Rejected edits must not trigger a third request');
assert.ok(!audited.tasks.task1.validation_warnings.some(w => w.includes('mes amis proches.')));
assert.equal(audited.tasks.task1.mistakes.length,1);
assert.deepEqual(audited.tasks.task1.priorities,['Practice Bonjour']);
assert.equal(audited.tasks.task1.corrections_incomplete,true);
const unavailable=checked();unavailable.tasks.task1.model_answer='model answer';
await verifyCorrections(unavailable,full,['task1'],async()=>{throw Error('offline')});
assert.equal(unavailable.tasks.task1.model_answer,'');
assert.deepEqual(unavailable.tasks.task1.mistakes,[]);
assert.deepEqual(unavailable.tasks.task1.suggested_corrections,checked().tasks.task1.mistakes);
assert.equal(unavailable.tasks.task1.corrections_checked,false);
assert.equal(unavailable.tasks.task1.omitted_corrections,checked().tasks.task1.omitted_corrections);
assert.equal(audited.tasks.task1.suggested_corrections,undefined);
assert.deepEqual(unavailable.tasks.task1.range,{lower:'B1',upper:'B2'});
for (const invalid of [[0,0],[99]]) {
  const data=checked();
  await verifyCorrections(data,full,['task1'],async()=>({task1:{accepted:invalid,remaining_errors:[],model_answer_ok:true}}));
  assert.deepEqual(data.tasks.task1.mistakes,[]);
}
const partial=checked();
await verifyCorrections(partial,full,['task1'],async()=>({task1:{accepted:[1],remaining_errors:['inexact quote'],model_answer_ok:true}}));
assert.deepEqual(partial.tasks.task1.mistakes.map(m=>m.original_text),['réponse']);
assert.equal(partial.tasks.task1.suggested_corrections,undefined);
const leftover=checked();
await verifyCorrections(leftover,full,['task1'],async()=>({task1:{accepted:[0,1,2],remaining_errors:['une lettre'],model_answer_ok:true}}));
assert.ok(leftover.tasks.task1.validation_warnings.some(w=>w.includes('une lettre')));
console.log('PASS typed changes, no-op/overlap exclusion, evidence-linked drills, best level, range widths, second review, residual errors and verifier failure.');

for (const quote of ['voici une réponse.', 'une réponse', 'réponse pour mes', 'Bonjour', '.']) {
  const raw = diagnostic();
  raw.tasks.task1.level_evidence[1].quote = quote;
  assert.equal(pedagogical.validatePedagogicalAssessment(raw,['task1'],full,true).tasks.task1.range, null);
}
for (const [level, quote, expected] of [
  ['B1','voici une réponse','B1'], ['B2','pour mes amis','B1–B2'],
  ['C1','pour mes amis',null], ['C1','fabricated text','B1'], ['uncertain','','B1']
]) {
  const assessment = checked();
  assessment.mock_projection = {lower:6,upper:8,rationale:'fixture'};
  await verifyCorrections(assessment,full,['task1'],async () => ({
    task1:{original_level:level,supporting_quote:quote,accepted:[],remaining_errors:[],model_answer_ok:false}
  }));
  assert.equal(taskGrade({pedagogical:assessment},'task1'),expected);
  assert.equal(assessment.mock_projection.lower,6);
}

// Evidence for a source finding must exist in the correct document and the answer.
const sourceExam = {...complete, answers:{...complete.answers,task3:'Le club finance les terrains. Les parents demandent une aide.'}};
const sourceReview = async (overrides = {}, offline = false) => {
  const assessment = projection();
  const task3 = assessment.tasks.task3;
  const first = {source:'One source', answer:'Le club finance les terrains.', supported:true};
  const second = {source:'Another source', answer:'Les parents demandent une aide.', supported:true};
  await verifyCorrections(assessment, sourceExam, ['task3'], async req => {
    const data = JSON.parse(req.contents[0].parts[0].text);
    assert.deepEqual(data.task3.source_checks,task3.source_checks);
    assert.ok(req.generationConfig.responseSchema.properties.task3.required.includes('comparison_ok'));
    if (offline) throw Error('offline');
    return {task3:{accepted:[],remaining_errors:[],model_answer_ok:false,
      document1:{...first,...overrides},document2:second,comparison_ok:true}};
  });
  return assessment;
};
const confirmedSources = await sourceReview();
assert.equal(confirmedSources.tasks.task3.source_evidence.document1.answer,'Le club finance les terrains.');
assert.ok(confirmedSources.mock_projection);
for (const change of [{source:'Another source'},{answer:'Les carrières sont courtes.'},{supported:false},{source:42}]) {
  const outcome = await sourceReview(change);
  assert.ok(outcome.mock_projection);
  assert.match(outcome.tasks.task3.validation_warnings.join(' '), /Task 3 .*document 1/);
  assert.equal(outcome.tasks.task3.source_checks.comparison,'');
  assert.doesNotMatch(outcome.tasks.task3.source_checks.document1,/One/);
  assert.equal(outcome.tasks.task3.source_checks.document2,'Two');
  assert.equal(outcome.tasks.task3.corrections_checked,true);
  if (change.supported !== false) assert.equal(outcome.tasks.task3.source_evidence.document1,undefined);
}
const offlineSources = await sourceReview({}, true);
assert.ok(offlineSources.mock_projection);
assert.match(offlineSources.tasks.task3.validation_warnings.join(' '), /Task 3 .*unavailable/);
assert.deepEqual(offlineSources.tasks.task3.source_evidence,{});

// A possible hors-sujet adds a warning and keeps the projection.
for (const key of all) {
  const report = projection();
  report.tasks[key].off_topic = true;
  const flagged = pedagogical.validatePedagogicalAssessment(report,all,complete);
  assert.deepEqual(flagged.mock_projection,projection().mock_projection);
  assert.deepEqual(flagged.tasks[key].range,{lower:'B1',upper:'B2'});
  assert.ok(flagged.tasks[key].risks.some(risk => risk.includes('off-topic')));
}
const partialReport = projection();
partialReport.tasks.task1.off_topic = false;
partialReport.tasks.task1.task_fulfilment_audit = [{requirement:'Date',met:false,finding:'Date missing'}];
assert.ok(pedagogical.validatePedagogicalAssessment(partialReport,all,complete).mock_projection);
const compactReview = diagnostic();
delete compactReview.tasks.task1.communication_pass;
delete compactReview.tasks.task1.language_pass;
assert.ok(pedagogical.validatePedagogicalAssessment(compactReview,['task1'],full,true).tasks.task1.range);

// Repeated-phrase mistakes are retained (not silently dropped) and normalized error_type matches priorities.
const repeatedExam = {...full, answers:{...full.answers, task1:'Je suis aller au parc et je suis aller chez mon ami hier soir.'}};
const repeatedReview = diagnostic();
repeatedReview.tasks.task1.level_evidence = [
  {quote:'Je suis aller au parc', domain:'linguistic', explanation:'Evidence.'},
  {quote:'chez mon ami hier soir', domain:'pragmatic', explanation:'Evidence.'},
];
repeatedReview.tasks.task1.mistakes = [{
  kind:'error', severity:'major', category:'Grammaire', error_type:'Accord du participe passé',
  original_text:'suis aller', corrected_text:'suis allé', explanation:'Participe passé après être.',
}];
repeatedReview.tasks.task1.priorities = [{
  quote:'suis aller', error_type:'accord du participe passe', drill:'Revoir être + participe passé.',
}];
const repeatedValidated = pedagogical.validatePedagogicalAssessment(repeatedReview, ['task1'], repeatedExam, true, 'gemini-helium');
assert.equal(repeatedValidated.tasks.task1.mistakes.length, 1, 'Repeated phrase mistake must be retained');
assert.equal(repeatedValidated.tasks.task1.priority_evidence.length, 1, 'Normalized error_type must preserve priority');
assert.equal(repeatedValidated.tasks.task1.priority_evidence[0].error_type, 'Accord du participe passé');

// Deterministic Task 3 source-copying risk when >=30% copied.
const copiedResult = reviewSourceUse(firstView + ' ' + original, ['Je comprends cette préférence.', 'le marché réunit davantage de voisins.']);
assert.ok(copiedResult.tasks.task3.risks.some(r => r.includes('source overlap')), 'High Task 3 source overlap must add deterministic risk');

// Structured Pass 2 remaining_errors merge directly into task.mistakes.
const structuredResidual = checked();
await verifyCorrections(structuredResidual, full, ['task1'], async () => ({
  task1: {
    accepted: [0],
    remaining_errors: [{ original_text: 'pour mes amis', corrected_text: 'à mes amis', explanation: 'Préposition attendue.' }],
    model_answer_ok: true,
  },
}));
assert.ok(structuredResidual.tasks.task1.mistakes.some(m => m.original_text === 'pour mes amis' && m.corrected_text === 'à mes amis'));
