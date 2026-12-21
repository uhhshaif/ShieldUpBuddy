# Stage 5.3 — Firestore security rules verification

> **Historical record (6 December 2026).** This report is kept as it was written. Some status lines are now out of date: for example, activities are now published and AI question generation is now implemented. For the current state, see [CURRENT_STATUS_2026-12-21.md](CURRENT_STATUS_2026-12-21.md).

## Purpose and method

Stage 5.2's callable integration tests use the Firebase Admin SDK. Admin SDK requests bypass Firestore security rules, so those tests alone cannot verify client access controls. Stage 5.3 adds automated tests using Firebase Rules Unit Testing contexts and the Firestore client SDK against the local Firestore emulator. Test users and documents are fictional and isolated to the emulator.

The tests do not change `firestore.rules`. They cover:

1. Unauthenticated access to protected learner records is denied.
2. An authenticated learner can read their permitted own profile and progress.
3. Reading another learner's private progress and attempts is denied.
4. A client cannot change `totalPoints` directly.
5. A client cannot create or modify attempts.
6. A client cannot create or modify progress.
7. A client cannot access `questionAnswers`.
8. A client cannot create or modify earned badges.
9. Learners can read published learning content.
10. Learners cannot read unpublished activities or their restricted question content.

## Verification results

| Check | Result |
|---|---|
| Clean Functions dependency install with `npm ci` (no `--legacy-peer-deps`) | Passed |
| `npm ls --all` | Passed (exit code 0) |
| Functions build | Passed |
| Existing Functions unit tests | Passed (9 tests) |
| Firestore security rules tests | Passed (10 tests) |
| Stage 5.2 emulator integration test | Passed (1 passed, 0 failed) |

The rules suite evaluates actual Firestore rules with client-authenticated test contexts. The existing Stage 5.2 integration suite continues to cover callable validation and reward behavior through the local Auth, Firestore, and Functions emulators. Learning content was seeded into local emulator Firestore only; activities remain `available`, not published, pending content approval. No live Firebase data was seeded or modified, and no deployment occurred.

## Dependency resolution

The test setup uses Rules Unit Testing v5 with the public `firebase` package to satisfy its peer dependency. The harness uses the Firestore compat client exposed by authenticated and unauthenticated Rules Unit Testing contexts; it does not directly import Firebase's internal packages. The separately pinned internal Firebase packages from the earlier setup were removed. The Functions production dependencies (`firebase-admin` and `firebase-functions`) and the frontend Firebase SDK were not changed as part of resolving the test dependency setup. The lockfile and Functions manifest were confirmed consistent by the clean `npm ci`; `npm ls --all` reported no dependency errors. Installation did not use legacy peer-dependency handling.

## Node.js 22 compatibility review

The Functions package declares Node.js 22, but the completed install and test verification used Node.js 24.14.0. Node.js 22 has not been used to run `npm ci`, the build, unit tests, or emulator tests, so runtime compatibility under Node.js 22 remains **unverified**.

The production Functions dependencies themselves are expected to support Node.js 22. The lockfile also contains `@firebase/database` 1.1.6 and `@firebase/database-compat` 2.1.8 with engine requirements of Node.js `>=24.12.0`, in a transitive Firebase Admin Realtime Database dependency branch. That branch is not used by ShieldUpBuddy's current Firestore-focused Functions code, but the packages are present in the dependency tree. Therefore Node.js 22 `npm ci` may emit `EBADENGINE` warnings (npm's default engine behavior is not strict); this specific install has not been run under Node.js 22. The test SDK's own nested database packages have Node.js 20-or-newer engine requirements and do not create the same Node.js 24-only constraint.

The Functions build and tests are expected to run on Node.js 22 based on the direct package requirements and test dependency engines, but the Node.js 24-only transitive packages mean this expectation is not a substitute for a Node.js 22 validation run. Record that run before treating Node.js 22 compatibility as verified.

## Scope and remaining work

- **Implemented:** Firestore rules and the Stage 5.1/5.2 backend described in their reports.
- **Tested locally:** ten client-context security-rule scenarios, nine unit tests, Functions build, and the Stage 5.2 emulator integration test.
- **Not deployed:** no Firebase resources were deployed; no live Firebase data was seeded or modified.
- **Not yet implemented:** missions, AI content generation and its review workflow, adaptive difficulty, and AP2 participant evaluation. These remain governed by `PROJECT_CONTEXT.md`.
- **Publication status:** learning activities remain unpublished pending content approval.
