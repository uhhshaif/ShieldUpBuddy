# ShieldUpBuddy — AP1 Prototype

ShieldUpBuddy is a React web prototype for cybersecurity awareness learning designed for elderly Malaysians. It covers seven topics and uses fictional learning content. It is an educational application, not a real-time scam detection or protection system.

## Current implementation status

Last updated 21 December 2026. For the full status by feature, see [documentation/CURRENT_STATUS_2026-12-21.md](documentation/CURRENT_STATUS_2026-12-21.md).

- **Implemented:** React frontend; Firebase Authentication; Firestore; second-generation Cloud Functions for answer checking, scoring, points, badges and rewards; Firestore security rules.
- **Implemented:** Easy, Medium and Hard levels for all seven topics, each with a bank of 15 questions. Every try shows 5 questions drawn at random, with the answer choices in a new random order.
- **Implemented:** Admin-only backend question generation with Gemini, with automatic checks before anything is published, and admin tools to correct, retire, disable, archive or regenerate questions.
- **Learner screens:** login and registration, dashboard, learning topics, topic guide, practice questions with feedback, attempt result, My progress, My badges, Rewards and Settings. The layout also works on phones, with a bottom tab bar.
- **Tested locally:** Functions unit tests (80 pass), frontend unit tests (14 pass) and the frontend build, all on 21 December 2026. The Firestore rules and emulator integration suites exist but were not re-run in that round; see [Stage 5.3](documentation/STAGE_5_3_VERIFICATION.md) for their last recorded results.
- **Not deployed:** No production deployment has occurred. All data is in the local emulator (project `demo-shieldupbuddy`).
- **Reserved for AP2:** Automatic adaptive difficulty and participant evaluation. Learning missions are out of scope for this prototype and are not shown.

**Current local question bank.** 21 published levels (7 topics × Easy, Medium, Hard), each with 15 questions: 315 questions in total.
- **132 were written by Gemini** in the app's generation pipeline. The first 66 were made before each question carried its own source label. Their level is recorded as `gemini-generated`.
- **183 were written outside the app with an AI assistant (Claude)** to replace questions that retold another question or did not fit their level. They are labelled `claude-authored` on each question.
  - They passed the same automatic checks as Gemini questions, and Gemini checked their answers when they were added.
  - Their wrong answers were later rewritten through the logged `correct` command, so that answer length no longer gives the right answer away.
- **The seven original handwritten starter sets** (three questions each) are archived, not deleted, so older learner records stay linked.

## Run the local Firebase Emulator development app

Install dependencies once, from the `ShieldUpBuddy` project folder:

```bash
npm --prefix frontend install
npm --prefix functions ci
```

From the `ShieldUpBuddy` project folder, start the app and local Firebase emulators with:

```bash
npm run dev
```

`npm run dev` and `npm run dev:local` start the local-only workflow. The app is served at `http://localhost:5173`. Firebase Authentication, Firestore, and Functions requests go to local emulators and do not use the live Firebase project.

This uses the fixed demo project ID `demo-shieldupbuddy`. The emulators import `.local/emulator-data` on startup. When you stop `npm run dev` with Ctrl+C, the launcher exports the Auth and Firestore data before shutting down. Each successful export preserves the previous snapshot in a separate `.local/emulator-data-previous-*` folder. These directories are ignored by Git. Before Vite starts, the launcher checks for existing Firestore topics and seeds the seven static starter topics only when the local topics collection is empty. Existing topic data and learner records are left untouched.

To seed the static content manually while the app is running, use a second terminal:

```bash
npm run seed:content:dry-run
npm run seed:content:local
```

The first command validates the seven topics, seven activities, 21 questions, 21 restricted answer keys and eight badge definitions without writing data. The second writes those documents to the local emulator only and publishes all seven activities for the prototype. It does not modify user profiles or learning records. If needed, these commands remain available for manual setup or recovery. Refresh the browser after seeding.

If the activities are already seeded and you only need to publish them again, run:

```bash
npm run guides:publish:local
```

This publishes the seven seeded activities in the local emulator only. It does not change cloud Firebase data or user progress. Refresh the app after running it.

To export emulator data manually while the emulators are running:

```bash
npm run data:export
```

The next `npm run dev:local` imports the saved accounts and documents automatically. Gracefully stop the app with Ctrl+C so the automatic export can finish. If an older emulator account was lost before any export was made, Firebase cannot recover its password or restore that account; create a new local account.

The project folder also provides `npm run test:frontend`, `npm run test:frontend:emulator`, `npm run test:functions`, `npm run test:rules`, and `npm run test:emulator` for the existing verification suites.

**Levels, pass mark and points.** Each topic has three levels (Easy, Medium, Hard) of five questions. A level is passed at 60% (3 of 5; 2 of 3 for the older starter sets). Each correct answer above the learner's saved best score on that level earns 10 points; the same or a lower score earns nothing, and points are never deducted. The first time a level is passed it also earns a one-time 20-point "level passed" bonus (maximum 70 points per level, 1,470 in total). Attempts below the pass mark still earn points for new correct answers but do not complete the level. A topic badge is awarded once, when every published level of the topic is passed, and the ShieldUpBuddy Champion badge when all seven topics are complete. Badges are never revoked, and levels completed before the pass mark was introduced stay completed. The progress screen shows each level as Passed, Not passed yet or Not started, with best scores and attempts.

**Question banks.** Each level keeps a bank of questions (target 15). Every attempt shows five of them, drawn at random by the `startActivityAttempt` Function, which picks questions the learner has not seen yet first, so three attempts show 15 different questions before any repeats. The draw is stored server-side in `questionDraws` (no client access): only the drawn questions can be checked with `checkActivityAnswer` or submitted with `submitActivityAttempt`, and each draw can be submitted once. Scores, the pass mark and points are per attempt of five, so the points rules above are unchanged. The app also shows the four answer choices in a new random order on every attempt. Answers are checked by option ID on the server, so the order never affects scoring. Banks grow in rounds of up to five questions under the same activity ID, so saved scores, completions and badges stay linked. New questions are generated with every situation already used in the topic (all three levels) listed for Gemini to avoid, and a deterministic check rejects any question whose situation is too similar to an existing one in the topic before the AI answer check runs. Older sets without `questionsPerAttempt` are answered in full, exactly as before.

**Rewards (extension beyond the original specification).** Learners can spend points in the Rewards section on in-app extras only: profile pictures (50 points), colour styles (simple styles for 100: Ocean, Forest, Sunset and Lavender change only the accent colour and a soft tint; premium flower styles for 200: Bunga Raya, Orkid, Teratai and Melur also add a soft flower pattern, a matching banner, rounded cards and flower-framed badges), interactive scam story cards (100, fictional stories written from the vetted guidance in `functions/src/vettedGuidance.ts`: the scam plays out as phone messages one tap at a time, the learner chooses what to do, and then sees the outcome, warning signs and lesson; nothing in a story is scored) and a printable Scam Smart certificate (600). Spending uses a separate balance: points to spend = `totalPoints` - `pointsSpent`. `totalPoints` (lifetime learning points used by progress and the gamification rules) never decreases. The `redeemReward` Function checks the balance in a transaction and records each reward once in `userRewards`, so retries and double taps never charge twice; `equipReward` switches an owned profile picture or colour style on. Learners change these in Settings under **Customise your account**, and the chosen picture is shown next to the welcome on the dashboard. Prices come from `functions/src/rewardCatalog.ts` (a unit test keeps the app's display catalog in step). Learners can read only their own `userRewards` and cannot change `pointsSpent` or `equipped`. No real-world vouchers are offered, so the feature never resembles a "claim your prize" scam message. For prototype demonstrations, Settings has a **Try all rewards for free** switch: it unlocks every reward for trying in that browser only (stored in `localStorage`). Nothing is redeemed, spent or saved, and the server-side ownership checks and Firestore rules are unchanged.

**Settings and accessibility.**
- **Name and text size:** learners can change the name shown on the dashboard and choose Normal, Large or Extra large text. Both are saved to the learner's profile.
- **Display options:** High contrast and Reduce movement (no confetti or moving badges). These are kept in that browser only.
- **Help:** a "Need help with a scam?" section with steps to take if money has been sent to a scammer.

## Local Gemini question generation (automatic validation and publication)

Every topic has three levels (Easy, Medium and Hard). Each level starts as a generated set of five questions and grows into a bank of 15 (21 levels, 315 questions). An admin generates questions in advance through the backend, and they are stored in Firestore. Learners never trigger generation and never see an admin or review interface. They choose any topic and difficulty and answer five questions drawn from the bank.

Each set goes through: Gemini generation → structural validation (exactly five questions, four distinct options, one valid answer, text limits) → deterministic content checks (no links, e-mail addresses, phone numbers other than 997, placeholders or "all of the above") → a second Gemini call acting as a strict checker (temperature 0) that must pass every criterion (correct answer, single defensible answer, accurate explanation, safe advice, topic relevance, difficulty, elderly-friendly language, Malaysian context) → atomic publication. A set that fails any step is never published; the failure is recorded and the set can be retried. After three consecutive failures a set is marked `needs-attention`. The prompts include vetted guidance from `functions/src/vettedGuidance.ts`; the team should check that guidance against official Malaysian sources before citing it.

When a generated Easy set is published, the original handwritten Easy set for that topic is archived (never deleted) and the topic's required activities are recomputed from published sets only. Existing scores, attempts, progress, points and badges are not changed, and previously awarded badges are never removed.

1. Copy `functions/.secret.local.example` to `functions/.secret.local` and add your own `GEMINI_API_KEY` value in a local editor. Do not paste the key into chat or commit the file. `.secret.local` is ignored by Git and the key is only read by Cloud Functions.
2. Optionally copy `functions/.env.demo-shieldupbuddy.example` to `functions/.env.demo-shieldupbuddy` to set `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
3. The installed Firebase CLI requires Java 21 or newer. In PowerShell: `$env:JAVA_HOME='C:\Program Files\Java\jdk-24'` and `$env:PATH="$env:JAVA_HOME\bin;$env:PATH"`, then start the app with `npm run dev`.
4. In a second terminal, grant the admin role to your local emulator account (server-side custom claim; it also removes the retired reviewer claim). The account must sign out and back in afterwards:
   `npm run admin:grant:local -- you@example.com` (revoke with `npm run admin:revoke:local -- you@example.com`).
5. Check coverage: `npm run questions:local -- status`. Show one set: `npm run questions:local -- show <activityId>`.
6. Generate: `npm run questions:local -- generate --admin you@example.com --wait`. The script prints the estimated number of Gemini requests (about two per set) and asks you to type `yes`. It generates one set at a time, saves each published set immediately, skips sets that are already published, and with `--wait` pauses until the rolling-hour limit or a provider rate limit allows the next set. The hourly limit is three generation requests per admin account. For local batch runs it can be raised to at most 20 with `QUESTION_GENERATION_LIMIT` in `functions/.env.demo-shieldupbuddy`; remove that line afterwards to go back to three. Stopping and re-running resumes safely. Use `--max N` to generate at most N sets. Add `--bank-size 15` to keep going after every level is published: the batch then adds five new questions at a time to the smallest banks first (Easy, then Medium, then Hard) until every level has 15. `--gap-minutes M` spaces requests out and `--busy-wait-minutes M` sets the first wait after the AI service reports it is overloaded (it doubles, then triples, if it stays busy).
7. Admin corrections (all logged in `questionSetAdminLog`, generated sets only):
   - `npm run questions:local -- disable|archive|restore <activityId> --reason "..."` (restore re-validates the set)
   - `npm run questions:local -- correct <questionId> --reason "..." [--prompt ...] [--scenario ...] [--explanation ...] [--option id=text] [--answer id]`
   - `npm run questions:local -- regenerate <topicId> <easy|medium|hard> --admin you@example.com` (keeps the activity ID, increases its version, keeps old questions)
   - `npm run questions:local -- reset <activityId>` (clears a stuck or failed generation job)
   - `npm run questions:local -- retire <activityId> --questions <id,id,...> --reason "..."` takes questions out of a level's bank, for example retellings of another question. The question documents and learner records are kept, and `generate --bank-size 15` refills the bank.
   - `npm run questions:local -- add <topicId> <easy|medium|hard> --file <set.json> --admin you@example.com` adds questions written outside the app. They are labelled `claude-authored` on each question and on the level's `questionSources`. They must pass the same checks, plus one real Gemini answer-check request, which uses one slot of the hourly limit.

Every correction is checked against the whole level before it is saved; if any check fails, nothing is saved. The log entry keeps the text before and after the change.

All automated tests use mocked Gemini responses (labelled `mock-generated`) and never call the provider. Do not run `firebase deploy` for this workflow.

### Migrate older attempt records locally

Older local attempts may still contain per-question `answerResults`. Start the Auth and Firestore emulators for `demo-shieldupbuddy` and leave the existing `.local/emulator-data` import in place. In a second PowerShell terminal, run a dry-run first:

```powershell
$env:GCLOUD_PROJECT = 'demo-shieldupbuddy'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
npm --prefix functions run migrate:attempts:dry-run
```

Review the document IDs and any reported errors. To apply the migration to that local emulator only:

```powershell
npm --prefix functions run migrate:attempts:apply
```

The migration copies validated answer details to the backend-only `attemptDetails` document, verifies existing details rather than overwriting conflicts, then removes `answerResults` from the learner-readable attempt summary in the same transaction. Re-running is safe. Malformed records and conflicts are logged and left unchanged for manual review. The script refuses to run without the `demo-shieldupbuddy` project ID and a loopback Firestore emulator host.

## Functions checks

From `functions`, install dependencies with `npm ci`, then use the project scripts:

```bash
npm run build
npm test
npm run test:rules
npm run test:emulator
```

The emulator test scripts require the Firebase CLI and a supported Java runtime. They use local emulators and fictional test data; they do not seed or deploy to production.

## Documentation

See [documentation/README.md](documentation/README.md) for the project documentation index. Do not add identifiable participant information to the repository.
