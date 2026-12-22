# Measuring TCF Canada writing accuracy

Gemini returns a pedagogical CEFR estimate for each assessed task. A supported estimate requires two distinct quotations from the learner’s response. The validator withholds the level for missing instructions, a blank answer, or a Tâche 3 response without both documents. Complete full mocks receive a separate NCLC writing projection. The [evaluation guide](tcf-writing-evaluation-guide.md) describes the rubric.

The existing verification request also estimates the original response’s level without seeing the first grade. When a verified quotation supports a different level inside the first range, the report retains the range and drops the single estimate. A disagreement outside the range withholds the task level while retaining the full-mock projection. The same request checks edits, remaining errors after accepted edits, and the illustrative answer. If the second check is unavailable, the report labels edits anchored to the submitted text as first-pass suggestions. The app records the grading model, rubric version and request fingerprint with the review.

For Task 3, the same verification request checks each source observation against a passage in that document and a corresponding passage in the response. The app checks that both excerpts exist and displays the original wording. The model still judges their meaning. If either pair is missing, an observation is disputed, the comparison is unsupported, or verification is unavailable, the report keeps the NCLC projection and withholds the comparison and reformulation comments. The task-level language estimate has its own evidence checks. A missing passage alone does not establish that the learner omitted an idea.

## Measuring agreement with a human rater

Store cases in a private JSON array outside the repository. Each record contains a unique `id`, `task`, `answer`, `gold` (one CEFR label), `source` (document/page or assessor reference), `examiner_rationale`, and `requirement` with `instruction`, `minWords`, `maxWords` and both source documents for Task 3. Verify provenance and permission to send the scripts to Google before running.

```sh
node scripts/calibrate-writing.mjs /path/to/cases.json --check
node --env-file=.env.local scripts/calibrate-writing.mjs /path/to/cases.json --run
```

Collect 20–30 learner responses to documented TCF Canada writing assignments spanning all tasks and both sides of B1/B2. Preserve both documents for Tâche 3 and keep rewrites and responses to the same assignment in one split. Assign each case a `split` of `development` or `held-out` before tuning prompts. Obtain independent CEFR decisions and rationales from a qualified FLE/TCF rater, preferably two raters with disagreements recorded before adjudication. A later official TCF Canada writing result can be paired with a full mock for a separate ability-level study. Keep per-task and ability-level outcome measures separate.

Run `node scripts/calibrate-writing.mjs cases.json --run --repeat 3` with a provider key in the environment. This makes three grading requests per held-out case. The tool measures first-pass level decisions only. The verification step can further reduce coverage in the app. It reports exact and within-one-level agreement among rated attempts, directional errors at B1/B2, range coverage, withheld and failed attempts, and how often pairs of rated runs disagree on the best estimate or range. Report coverage alongside agreement so withholding cannot inflate apparent accuracy.

### TCF Canada examples for development

| Source | What to compare |
|---|---|
| [France Éducation international, TCF Canada writing sample](https://www.france-education-international.fr/test/exemples-epreuves-tcf) | Select the writing sample labelled “TCF TP / TCF CANADA / TCF QUÉBEC”. Use its three tasks to check assignment format and instructions. These prompts supply no candidate-level rating for measuring agreement. |
| [Team TCF Canada, annotated Task 2 at B1](https://tcf-canada.com/fr/blog/copie-niveau-b1-exemple) | Compare the illustrated B1 narrative with the B2 rewrite to study how justification and organization affect feedback. The publisher describes the example as written to illustrate the level. |
| [TCF Canada Coach, nine annotated responses](https://www.tcfcanadacoach.com/tcf-canada/expression-ecrite/exemples/) | Compare the publisher’s B1, B2 and C1 versions of a cooking-course invitation, a train-trip review and a synthesis about remote work. Six responses illustrate the publisher’s NCLC 7–8 or 9–10 targets. |
| [Formation TCF Canada, annotated copies](https://formationtcfcanada.com/exemples-copies-corrigees-expression-ecrite-tcf) | Compare the two versions of the late book return, neighbourhood cleanup and city traffic tasks. Check whether an edit fixes a genuine error or makes an already adequate response more effective. |

The publishers describe their NCLC targets as illustrative. Keep these examples in development and exclude them from held-out agreement statistics. No independently rated TCF Canada scripts were available for this revision.

### Blind comparisons with publisher examples

Use the annotated examples from Avec Vitesse for [Task 1](https://www.avecvitesse.ca/fr/blog/tcf-canada-writing-task-1), [Task 2](https://www.avecvitesse.ca/fr/blog/tcf-canada-writing-task-2) and [Task 3](https://www.avecvitesse.ca/fr/blog/tcf-canada-writing-task-3). The authors wrote the examples to illustrate estimated CEFR levels. Record each as `"split": "development"`, put the publisher's estimate in `gold` and identify it as a publisher estimate in `examiner_rationale`. Keep the original prompt, answer and both Task 3 documents free of commentary, labels and headings that reveal the target.

```sh
node --env-file=.env.local scripts/calibrate-writing.mjs /path/to/examples.json --development
```

This mode selects only explicit development records. The default live mode (`--run`) excludes them. Each request contains one original answer, its assignment and the simulator's grading instructions. All comparisons happen locally after grading. Compare the same model and cases across versions, report failures separately, and keep the first successful estimate per case when retrying outages. These examples are never appended to student requests.

#### 21 December 2026 development comparison

Gemini Helium graded nine Avec Vitesse examples individually with publisher labels hidden. The first pass used three examples per task. We retried unavailable requests and retained the first successful result. The second verification pass was outside this comparison.

| Task | Publisher estimates in page order | v14 best estimates | v15 best estimates |
|---|---|---|---|
| 1 | B1, B2, B2 | B1, C1, B2 | B1, B2, unavailable |
| 2 | B1, B2, C1 | B1, B2, C1 | B1, unavailable, C1 |
| 3 | B1, B2, C1 | B1, C1, C1 | B1, unavailable, unavailable |

The original ranges included all nine publisher labels. On the five paired cases, exact agreement went from four to five. HTTP 503 and 429 responses prevented four comparisons, including the second B2/C1 disagreement. These examples informed the revisions, so these counts cannot establish accuracy on unseen student work. Flash-Lite withholds CEFR levels by design. Results from other models are excluded.

The revised rubric asks what sustained control justifies C1. It credits concise purposeful links in a message, looks for commentary grounded in the experience in Task 2, and checks whether the writer connects both views and develops a position in Task 3.
