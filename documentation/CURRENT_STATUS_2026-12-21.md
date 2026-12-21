# ShieldUpBuddy: current status (21 December 2026)

This report gives the state of the AP1 prototype on 21 December 2026, using the categories from `PROJECT_CONTEXT.md` section 21. It replaces the status lines in the 6 December reports, which are kept unchanged as a record of that date. Everything below was checked in the local Firebase Emulator Suite (project `demo-shieldupbuddy`). Nothing has been deployed.

## Feature status

| Feature | Status |
|---|---|
| Login and registration (Firebase Authentication) | Completed and verified locally |
| Dashboard, learning topics and topic guide | Completed and verified locally |
| Seven topics, each with Easy, Medium and Hard levels chosen by the learner | Completed and verified locally |
| Practice questions with right and wrong answer feedback and explanations | Completed and verified locally |
| Question banks: 15 questions per level, 5 drawn at random per try (unseen first) | Completed and verified locally |
| Answer choices shown in a new random order on each try | Completed and verified (unit test; scoring uses option IDs) |
| Server-side answer checking, scoring, points and pass mark (Cloud Functions) | Completed and verified locally |
| Topic badges and the all-topics badge (awarded once, never revoked) | Completed and verified locally |
| My progress and My badges screens | Completed and verified locally |
| Rewards: profile pictures, colour styles, scam story cards, certificate | Completed and verified locally (extension beyond the original specification) |
| Settings: name, text size, high contrast, reduce movement, scam help | Completed and verified locally |
| Phone layout with a bottom tab bar | Completed and verified locally |
| Admin-only Gemini question generation with automatic checks and publication | Completed and verified locally (real Gemini runs made with the student's approval) |
| Admin tools: correct, retire, add, disable, archive, restore, regenerate | Completed and verified locally; every change is logged in `questionSetAdminLog` |
| Firestore security rules | Implemented; suite last recorded as passing in Stage 5.3 and not re-run on 21 December |
| Production deployment | Not done (out of scope for AP1 so far) |
| Node.js 22 runtime check | Not verified; all testing used Node.js 24.14.0 (see Stage 5.3) |
| Automatic adaptive difficulty | Planned for AP2 |
| Participant evaluation | Planned for AP2, subject to supervisor confirmation and ethics approval |
| Learning missions | Out of scope for this prototype |

**Points rules.** The rules in use are described in the root README: 10 points for each correct answer above the learner's best score on a level, a one-time 20-point bonus for passing at 60%, and never any deduction. They differ from the "first completed attempt" policy written in Stage 5.1.

**Changes from the report.** Every deliberate difference from the report is listed in `PROJECT_CONTEXT.md` section 24, "Approved changes during development" (C1–C5):
- C1: question banks
- C2: points and pass mark
- C3: automatic validation instead of human approval
- C4: questions written with Claude
- C5: rewards shop

Each still needs supervisor confirmation and an update in the academic report.

## Question bank

All 21 levels are published, with 15 questions each (315 in total).

| Source | Questions | Notes |
|---|---|---|
| Gemini, in the app's pipeline | 132 | 66 of these come from the first round, made before each question carried its own label. Their level records `gemini-generated`. |
| Written with an AI assistant (Claude), labelled `claude-authored` | 183 | Written to replace questions that retold another question or did not fit their level. |

The 183 `claude-authored` questions:
- passed the same automatic checks as the Gemini questions;
- had their answers checked by Gemini when they were added;
- later had their wrong answers rewritten through the logged `correct` command, so the right answer is no longer the longest choice more often than chance.

The seven original handwritten starter sets are archived, not deleted.

**Checks run on 21 December 2026:**
- All 315 questions pass the server content check.
- No question sits in the wrong level and there are no exact or near duplicates.
- Each level has 15 questions and shows all 15 across the first three tries.
- The random draw is even: each question was picked 9,862–10,118 times in 30,000 tries.
- The right answer is clearly the longest choice in 10 of 315 questions.

Remaining notes, not errors:
- 70 questions do not name a Malaysian place, bank or agency explicitly.
- 31 sentences are longer than 25 words.

## Verification on 21 December 2026

| Check | Result |
|---|---|
| Functions unit tests | 80 passed, 0 failed |
| Frontend unit tests | 14 passed, 0 failed |
| Frontend production build | Passed |
| Question bank integrity (question documents, answer keys, four options, no answer leaked to learners) | 315 checked, no problems |
| Firestore rules suite and emulator integration suites | Not re-run (they would conflict with the running emulators) |

The code was also cleaned up: unused code, styles and files were removed, with no change in behaviour. The tests and build above were run after this cleanup.

## Remaining work

1. Run `npm run test:rules`, `npm run test:emulator` and `npm run test:frontend:emulator` with the development emulators stopped, and record the results.
2. Take real screenshots of the running app for Figure 5.13 of the report.
3. Update the academic report for changes C1–C5 (PROJECT_CONTEXT.md section 24) and confirm them with the supervisor. C3, automatic validation instead of human approval, matters most.
4. Remove `QUESTION_GENERATION_LIMIT` from `functions/.env.demo-shieldupbuddy` when no more batch generation is planned, so the hourly limit goes back to three.
5. Validate under Node.js 22 before treating that runtime as supported.
6. AP2: adaptive difficulty and participant evaluation.
