# Maintaining Écriture

## Before changing code

Use Node 22 and Python 3.11 to match the repository checks. Start from the project root.

```sh
git status -sb
git fetch origin main
git log --oneline --left-right HEAD...origin/main
```

A fetch updates the local record of GitHub's branch. It leaves the checked-out files alone. If the tree is clean and only behind, run `git merge --ff-only origin/main`. If local changes exist, save them on a branch before reconciling changes. The daily topic workflow can advance main while you work.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Guest practice works without provider keys. See [local setup](LOCAL-SETUP.md) for the account, grading and queue configuration.

## Where changes belong

| Area | Files | What to check |
|---|---|---|
| Routes and account isolation | `src/App.tsx`, `src/context/WorkspaceContext.tsx` | Hash routes, switching accounts, pending writes |
| Writing and timing | `src/pages/Simulator.tsx`, `src/utils/practice.ts` | Draft recovery, pause, resume and expiry |
| Question library | `src/data/questions.json`, `scripts/import_data.py` | Keep combination IDs and Task 3 sources intact |
| Coaching | `src/utils/studyCoach.ts`, `src/components/StudyCoach.tsx` | Eligibility, repeated error labels and time limits |
| Spaced review | `src/utils/correctionDrill.ts`, `src/utils/mistakeLifecycle.ts` | Local midnight, duplicate pairs and missed items |
| Phrases and recovery | `src/components/PhraseBank.tsx`, `src/utils/workspaceStorage.ts`, `src/utils/backup.ts` | Duplicate phrases, import, deletion and concurrent edits |
| Offline installation | `vite.config.ts`, `scripts/offline-worker.js`, `src/utils/offline.ts`, `public/manifest.webmanifest` | Static file list, update lifecycle and network status |

The coach reads saved reviews locally. It uses at most ten dated, complete mock estimates, including rewrites. A range of 6–7 overlaps the target. A range of 7–8 meets it. Missing grades do not enter the denominator. These figures describe practice results and cannot predict a pass.

Patterns use the latest ten sessions with checked corrections. A repeated error label must occur in at least two distinct sessions, with the original passage present in the answer. Optional improvements and incomplete checks are excluded. Labels are normalized for case, spacing and separators. Different descriptions of the same grammar rule can remain separate.

The daily plan prioritizes the task associated with the leading pattern, breaking ties by least practice. It selects a task that fits the time budget and adds five-minute reviews if there is room. With 60 minutes available and an exam one to seven days away it suggests a full mock. The exam date and time budget stay in the local workspace and are included in backups. The NCLC target never goes to the grader.

## Storage and recovery

Use **Settings → Export my writing** before clearing site data or changing browsers. Save the file privately. It includes original writing, feedback, phrases and study progress. After five saved sessions, Home offers a reminder. Exporting or postponing it defers the prompt for a week.

Try an import in a fresh guest profile first. Check writing counts, one draft, a phrase cue and the next review date. The importer accepts versions 1–5 up to 15 MB. It preserves the current draft, existing notes, goal, plan settings and cues when keys match. For duplicate submissions with the same answers it can use newer feedback. Imports do not automatically mark writing for upload.

Each guest or account has its own browser storage prefix. Drafts stay on the device. Account history retries pending saves on reconnect. Learning progress uses revision checks and per-item merges. Phrases are keyed by their normalized French text. A second device must use the same signed-in account to sync.

The schema lives in `supabase/`. Follow [setup instructions](LOCAL-SETUP.md) before applying SQL to a new project. Check installed schema and backups before applying migrations to an existing project.

| Table | Purpose | SQL file |
|---|---|---|
| profiles, submissions | Account and writing history | schema.sql, repair-ai-feedback.sql |
| learning_progress | Per-account progress JSON and revision | learning-progress.sql |
| evaluation_jobs | Queued reviews and private response cache | evaluation-jobs.sql, evaluation-cache.sql |
| ai_usage_daily | Provider totals | ai-usage.sql |
| error_logs | Restricted diagnostics | error-logs.sql |

No new SQL is required for the coach or phrases when learning progress is already configured.

## AI and hosting

The Vercel project uses Vite and serves `dist` plus the functions under `api/`. Review `vercel.json` when changing server imports or routing. Keep credentials in the host environment or ignored `.env.local`. Never include provider credentials in a client variable, Git or the service worker.

- `server/geminiModels.ts` defines Gemini Helium first. `GEMINI_MODEL` can override individual practice. Full mocks use the first model.
- `GEMINI_KEY` and `GEMINI_BACKUP_KEY` are server credentials. The existing `GEMINI_API_KEY` and `GEMINI_BACKUP_API_KEY` aliases are accepted.
- With `CQL_KEY`, eligible outages can send the requested writing and task to Canada Quant Labs. See `server/cql.ts` and `server/providerTransport.ts`. Check both queued and direct paths when changing fallback order.
- `api/gemini.ts` handles direct grading and verification. The optional queue uses `api/evaluate.ts`, `api/evaluation-worker.ts`, QStash and Supabase. See [background reviews](LOCAL-SETUP.md#background-reviews).
- When changing grading behavior, review `src/utils/reviewVersion.ts`, update scoring regression fixtures and check that previous cached results cannot be mistaken for new grades.

## Release checklist

```sh
python3 -m unittest discover -s tests -p 'test_*.py'
npm test
npm run build
git diff --check
npm run preview -- --host 127.0.0.1
```

1. Open the preview in a fresh browser profile. Check **Settings → Offline practice**. Wait for readiness, disconnect, reload, start a task, type a draft, reload again and verify the answer. Test the phrase bank and library offline. Reconnect before testing sign-in or grading.
2. Test phone and desktop widths in English and French. Open a saved review, save a phrase, practise it and verify that the cue survives reload.
3. Push the reviewed commit to the intended GitHub branch. Check GitHub Actions and verify the Vercel deployment commit before sharing it. Use the previous known-good Vercel deployment for rollback if needed. Preserve user data and avoid reversing database migrations automatically.
4. The production build generates `dist/sw.js` from the static asset list. Never edit generated files directly. New offline assets outside the bundle must be added to the explicit list in `vite.config.ts`. An update waits for older app tabs to close before activation.

## Troubleshooting

| Symptom | Action |
|---|---|
| Old interface after deployment | Save drafts, close all app tabs and installed windows, then reopen online. Verify the deployed commit and worker status. |
| Offline preparation fails | Check HTTPS or localhost, browser storage and network responses for the manifest, worker and question JSON. The development server does not install a worker. |
| History appears empty offline | Check browser profile and workspace. Expired sessions may require online sign-in. Preserve local data until the account is confirmed. |
| Save or sync failed | Keep the editor open, download the draft or copy the writing, then export a backup. Check storage space and retry account sync in Settings. |
| AI review stalls | Keep the request ID, inspect the queue and server logs, and reopen the saved review before starting a new one. Check the environment scope of provider credentials and the queue callback origin. |
| Topics have stopped updating | Inspect the daily GitHub Actions run and catalog validation. Do not replace the catalog with an incomplete scrape. |
