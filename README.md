# Écriture — TCF Canada writing practice

A personal writing workspace focused on regular practice toward NCLC 7. The goal
shapes the study experience; it is deliberately **not** passed to the AI as a grade
target.

## Use the app

- **Today:** choose a task, resume an unfinished draft, or take a full mock.
  **Combinaison au hasard** selects one complete combination with all three tasks;
  drawing a combination does not start the session or timer.
- **Practice library:** search the existing question collection, filter by year,
  bookmark topics, and choose a guided task or a 60-minute mock. The random picker
  shows exactly one matching combination and keeps that set when switching tasks.
- **Writing workspace:** a large editor beside the prompt and source documents, automatic
  local draft saving, French accents, live word counts, and optional help. The
  Expand control hides the references for more writing space. A self-checklist
  and TCFFormation templates remain available on demand. Guided
  practice has an optional timer; full mocks hide the writing aids and finish at
  60 minutes. The timer survives reloads.
- **Review:** request writing feedback explicitly. **Copier tout**
  exports the prompts, source documents and original answers for a tutor,
  with a manual copy fallback when clipboard access is blocked. Read evidence, corrections and
  revision priorities alongside the original text, then rewrite the same task.
  Both versions remain in your journal.
- **Mistake trainer:** on Today, practise up to three distinct notebook passages per
  round. Due reviews come first, with missed passages ahead of matches. Repeated
  errors take priority among new passages. Matches schedule reviews after 1, 3,
  7 and then 14 days. A miss or reveal resets the sequence for tomorrow.
  Dates follow local calendar days. Only this trainer changes the schedule,
  which travels with workspace progress and backups. No AI request is needed.
- **My corrections:** practise correcting your own sentences before revealing
  saved corrections. The reviewed status is self-reported, not a mastery score.
- **My progress:** session counts, revisions, task balance, and supported full-mock
  NCLC ranges, plus a seven-day activity tracker shared with the home page. Missing estimates are not displayed as zero.
- **Settings:** choose English or French feedback,
  export/import a practice backup, or use the optional existing Supabase account.

The moon/sun control in the top bar switches between light and dark mode. The
choice is saved in this browser and applied before the app paints on a later
visit; the system preference supplies the initial default. Both themes use larger
reading text, neutral foreground colours and shared contrast-tested surface tokens.

## Run locally

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open the URL printed by Vite. You can practise locally without an account. Sign in to request feedback. Grading
uses `/api/gemini`, which reads the deployment's server credentials. Learners do
not need personal API keys. Your writing and saved corrections remain usable
without AI. Drafts and local-mode work belong to this browser profile; use a
backup to move them to another device.

Configure `GEMINI_KEY` and optionally `GEMINI_BACKUP_KEY` in Vercel (or
`.env.local` for local development). The function also accepts the existing
`GEMINI_API_KEY` and `GEMINI_BACKUP_API_KEY` names for compatibility; their
values are excluded from browser builds. Existing browser-entered keys are ignored.
Mock exams start with Gemini Helium. With the optional server-only `CQL_KEY`, a temporary outage, timeout or quota error on the starting Gemini model can route the requested task text and writing to [Canada Quant Labs](https://app.cql.ca/docs) for `DeepSeek-V4.1-Flash-1214`. Gemini credentials are tried first. Remaining Gemini models are available if CQL fails within the deadline. CQL-graded responses also use CQL for verification first. Delete the variable and redeploy to disable this fallback.
Practice starts with Gemini Helium by default. Set `GEMINI_MODEL` to override the practice model.

See [LOCAL-SETUP.md](LOCAL-SETUP.md) for optional account storage and Vercel setup.

## Admin AI usage

Run [supabase/ai-usage.sql](supabase/ai-usage.sql) in the Supabase SQL editor.
The deployment needs `SUPABASE_URL` (or `VITE_SUPABASE_URL`) and the server-only
`SUPABASE_SERVICE_ROLE_KEY`. Deploy the app and open **Settings → AI usage** with
`app_metadata.role = "admin"`. Use the refresh button after a review.

Daily UTC totals cover all users. Each grading or verification attempt counts
once, including retries. Reusing a saved grade only counts new provider calls.
The panel shows how many calls returned token counts. Missing metadata, failed
writes and calls before setup can leave gaps. The optional daily target is local
to the browser and account. It does not enforce a limit or read remaining quota.
Only aggregate counts by model, stage and primary or backup key are stored.

## Error diagnostics

`supabase/error-logs.sql` adds the admin-only `error_logs` table. Configure
`SUPABASE_SERVICE_ROLE_KEY` on Vercel and use **Settings → Error logs** while
signed in with `app_metadata.role = "admin"`. Logs record server failures,
primary/backup attempts, browser connection failures and invalid assessments,
linked by the reference displayed with an error. Writing, prompts and credentials
are excluded. See [setup details](LOCAL-SETUP.md#error-logs).

## Grading and reliability

The browser sends the catalog reference, answers, practice task selection and feedback language. Vercel resolves the question from the catalog, builds the grading and verification requests, and returns the checked assessment. Both graders use `src/services/evaluationInstructions.ts`, the supplied
[assessment guide](docs/tcf-writing-evaluation-guide.md), and the evidence validator.
A task receives a pedagogical CEFR range only when supporting excerpts can be
verified against the learner's original text. Every complete mock review includes an
unofficial NCLC range. An isolated task does not determine final /20
or NCLC. A separate request to the starting model checks proposed edits, examples and the edited text. A rejected edit triggers a final check of the retained edits. If the second check is unavailable, the report labels edits anchored to the submitted text as first-pass suggestions.

There are no automatic evaluation requests. Matching saved reviews are reused
when the submission, feedback language and rubric version match.
A successful fallback review is reused rather than restarting the chain. The actual
model and original requested model are saved separately and shown with the review. Concurrent identical
requests share one in-flight call. For each model, the optional backup key is tried at most once after a supported
HTTP error. The default Gemini order is **Helium → 4 Hydrogen → 3.6 Flash → 3.8 Flash →
3.5 Flash-Lite**. HTTP 404 (model unavailable) and 429 (quota) advance after available keys are exhausted.
Helium and Hydrogen also try the distinct backup key after a provider 502, 503, 504, timeout or connection failure. Hosting gateway 504 responses are
logged as timeouts and stop with a saved-writing message. There
are at most five Gemini models and two keys per model. It stops on the first successful
response. Flash models advance directly after a provider deadline.
The Vercel function reads both keys at request time and tries the backup on the
same model after a supported HTTP rejection. No browser key or build-time
credential flag is required. Missing server credentials produce a deployment
configuration error rather than asking the learner to enter a key.
During Gemini grading, browser/gateway timeouts, network interruptions and invalid output do not trigger
another synchronous request. Failed reviews preserve existing saved feedback.
Rate-limit cooldowns use hashed transport/model identifiers, never stored raw keys.

Optional background reviews address [issue #5](https://github.com/prajjwaldevkota/TCF-Writing/issues/5).
When enabled, `POST /api/evaluate` stores the submission and returns a job ID;
QStash delivers `/api/evaluation-worker`, with one provider request per invocation
and bounded retries/backoff across keys and models. Supabase stores the result
even when the browser is closed. Reopening the same submission resumes its job
without starting another review. Signed-in owners receive Supabase Realtime
updates; fallback status polling checks every 30 seconds in a visible tab and
every 2 minutes in a background tab. Completion notifications trigger an
immediate status check; intermediate Realtime updates do not add requests.
Status checks read the saved job and do not call Gemini. Failed
jobs remain available for diagnosis. See [background review setup](LOCAL-SETUP.md#background-reviews).

Completed reviews also have a private **7-day response cache** in the existing
Supabase job store. It matches the exact model request (including answers,
questions, language and generation settings) and rubric version. Both direct and queued reviews reuse the grading response and the validated second reading across Gemini and Canada Quant Labs. A full hit makes no provider calls. If the second reading was unavailable or its inputs changed, only verification runs again. Evidence checks still run locally on the server. Cache reads never extend expiry.
Both review endpoints verify a Supabase session before generating feedback.
The cache belongs to the verified account. Direct results are stored after server validation. Queued results become reusable after the browser acknowledges the saved review. Failed, blocked and truncated
responses are excluded. Matching completed browser jobs are also reused directly.
**Request a new review** bypasses the completed-response cache. Apply
[supabase/evaluation-cache.sql](supabase/evaluation-cache.sql) before deploying
this feature on an existing database.

The final Flash-Lite fallback withholds task CEFR levels. Complete mocks still include an unofficial NCLC range.
`GEMINI_MODEL` may override its starting point; no browser selection is needed. These have published [free API tiers](https://ai.google.dev/gemini-api/docs/pricing),
checked November 14, 2026. Project access and limits vary; a model selection does
not change billing settings. [Google quotas](https://ai.google.dev/gemini-api/docs/rate-limits)
are per project, not per API key: another key in the same project adds no quota.

Assessors receive short verbatim excerpts to reduce quotation mismatches. A level
still requires two distinct verified quotations; a withheld level can be reassessed
explicitly. Existing saved reviews are not silently regenerated. **Copier tout**
includes source documents and original answers, with a manual copy fallback.

## Validate

```sh
npm test
npm run build
```

The regression files cover evidence validation, JSON parsing, quota handling,
request deduplication, review caching, NCLC comparisons, draft recovery, revision
lineage, backup safety, persistence and cloud/local metadata merging.

The practice flow is checked in isolated Brave browser sessions, using synthetic
AI fixtures for retry and failure paths. Live grading is not a calibration study.
Account sync and deployed configuration require verification in your own
Supabase/Vercel environment.

## Coaching and offline study

On Home, choose your available time and optionally set an exam date. Progress
shows recent NCLC 7 ranges and verified recurring errors. Open Corrections to
save a French phrase with a recall cue, or save an excerpt from a reviewed
correction or example. The study tools use existing data without new AI calls.

Open Settings on the production build to check offline readiness or install
the app where supported. Load it online first. Sign-in, grading and account
sync require connectivity. Export a backup before clearing browser storage.

See [MAINTENANCE.md](MAINTENANCE.md) for the release checklist, architecture,
backup recovery, database tables and provider troubleshooting.
