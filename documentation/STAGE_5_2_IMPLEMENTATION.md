# Stage 5.2 — Secure answer validation and reward processing

> **Historical record (6 December 2026).** This report is kept as it was written. Some status lines are now out of date: for example, activities are now published and AI question generation is now implemented. For the current state, see [CURRENT_STATUS_2026-12-21.md](CURRENT_STATUS_2026-12-21.md).

## Implemented scope

The Functions backend exports two authenticated callable functions:

- `checkActivityAnswer` validates a selected option against the Admin SDK-only `questionAnswers` collection and returns only `isCorrect` and the explanation. It checks that the topic is active, the activity is published, and the question belongs to that activity. It never sends `correctOptionId` to the client.
- `submitActivityAttempt` validates the full answer set again on the server, derives the learner UID from callable auth context, requires an existing `users/{uid}` profile, and performs attempt creation, progress updates, point changes and any badge award in a Firestore transaction. Client-supplied UID, score and points are rejected.

Answer submission requires exactly one valid option for every question ID listed on the published activity. Duplicate, omitted, extra or malformed answer entries are rejected. Attempts use a stable document ID for request retries; a repeated ID with the same answers returns the stored result, while reuse with different answers is rejected. A separate per-topic `completedActivityIds` marker ensures two simultaneous submissions with different attempt IDs cannot earn the same activity reward twice.

The first completion awards 10 points per correct answer and, for scenario activities, one 20-point completion bonus. Incorrect answers earn no answer points and never subtract points. Repeated practice records a new attempt but awards no further points. Topic and overall badges use deterministic user-badge document IDs and are created in the same transaction as progress. No mission rewards are implemented.

Attempt records include question IDs, selected option IDs and correctness for the learner's own performance history. They do not contain credentials or personal financial details. The client receives correctness feedback and the explanation for the selected answer, but no correct option ID and no indication of an unselected correct option.

## Firestore content migration

`functions/scripts/learningContent.json` retains the learner-facing topic, scenario, question, option and explanation content from the existing seven-topic data. `functions/scripts/questionAnswers.json` stores the matching answer keys separately. The dry-run seeder creates topics with `requiredActivityIds`, activities with `questionIds`, learner-only questions, restricted answer documents and badge definitions. Existing activity statuses are preserved as `available`; review and publication remain a separate human decision.

The seeder defaults to a dry run. Its explicit `--apply --project-id <project-id>` mode uses create-only batch writes, so existing documents are not replaced. Learning content was seeded to the local Firestore emulator with fictional project content only. No live Firebase data was seeded or modified. Existing activity statuses remain `available`, not published, pending content approval.

## Missing profile recovery

Attempt submission stops with a clear `failed-precondition` message if `users/{uid}` is missing. Do not fix this by asking the learner to register again or by blindly writing `totalPoints: 0` over a document. An authorized administrator should:

1. Confirm the Firebase Auth UID and inspect whether `users/{uid}` exists.
2. If it exists, preserve it and investigate the original error; do not reset points.
3. If it is absent, inspect that UID's trusted attempt records and verify their reward totals. Use those records to reconstruct the point balance; use zero only when there are no earned attempt rewards.
4. Create the profile with a create-only Admin SDK operation (never `set`/merge over an existing record), preserving the verified balance and any recoverable display-name and text-size values.
5. Recheck the record and have the learner retry. Keep an audit note of the repair.

If the trusted records cannot establish the prior balance, pause repair and investigate rather than guessing or resetting it.

## Emulator checks

`firebase.json` defines local Auth, Firestore and Functions emulator ports. The Stage 5.2 integration test creates fictional users and content only in the emulators. It checks callable feedback privacy, authentication, missing profiles, exact answer-set validation, the 40/50 point examples (two of three and three of three correct), the 20-point all-incorrect scenario completion, retry behavior, concurrent attempts, and badge uniqueness.

**Local verification result:** the Functions build passed, all 9 unit tests passed, and the emulator integration suite passed (1 passed, 0 failed). The suite ran against local Auth, Firestore and Functions emulators. Learning content was successfully seeded into local emulator Firestore; activities remain `available` and unpublished. No live Firebase data was seeded or modified, and nothing was deployed. Firestore client-rule verification is separately documented in [Stage 5.3](STAGE_5_3_VERIFICATION.md).

## Security notes and boundaries

Firestore rules continue to deny all client writes to attempts, progress, question answers, points and earned badges. They allow only the authenticated learner to read their own profile and progress records, and only published learning content is readable. Cloud Functions use the Admin SDK, which bypasses those rules, so all validation remains inside the callables.

The immediate answer-feedback callable necessarily acts as a correctness oracle for a selected option. Correct keys are not sent, but a determined authenticated user could repeatedly try options. Consider server-side rate controls or a later flow that returns feedback only after a committed attempt if abuse becomes a concern; do not change the approved learning feedback without product review.

No adaptive difficulty, AI validation, mission reward, deployment, billing-plan change or interface redesign is part of Stage 5.2.

## Implementation and verification status

- **Implemented:** callable answer validation; transactional attempt, progress, points and badge handling; replay and concurrent-reward protection; separate learner-facing content and restricted answer keys; local content seeder.
- **Tested locally:** build, 9 unit tests, and the 1-test emulator integration suite described above. The dedicated client-SDK Firestore rules suite is Stage 5.3.
- **Not deployed:** no production deployment occurred and no live Firebase data was seeded or modified.
- **Not yet implemented:** missions, AI content generation or content-validation workflow, and adaptive difficulty. Activities remain unpublished pending content approval.

The Node.js 22 runtime declared by the Functions package has not yet been tested directly; verification ran under Node.js 24. See Stage 5.3 for the runtime dependency review.
