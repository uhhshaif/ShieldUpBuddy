# Stage 5.1 — Firestore and backend foundation

> **Historical record (6 December 2026).** This report is kept as it was written. Some status lines are now out of date: for example, activities are now published and AI question generation is now implemented. For the current state, see [CURRENT_STATUS_2026-12-21.md](CURRENT_STATUS_2026-12-21.md).

This report covers the Firestore data model and backend/security foundation established in Stage 5.1. The infrastructure and rules are implemented in the repository and have since been exercised locally. Stage 5.1 itself did not implement reward processing or deploy resources; callable answer validation and rewards were added in Stage 5.2. Nothing has been deployed to a production Firebase project.

## Collections and document IDs

| Collection | Document ID | Purpose and main fields |
|---|---|---|
| `users` | Firebase Authentication UID | Existing profile: `displayName`, `textSize`, `totalPoints`, `createdAt`. Registration can create a profile with `totalPoints: 0`; clients cannot change that total afterward. |
| `topics` | Stable `topicId` | Published topic metadata such as `title`, `description`, `order`, and `active`. |
| `activities` | Stable `activityId` | Activity metadata: `topicId`, `type`, `difficulty`, `title`, `status`, `source`, and `reviewedAt`. Mission activities use `type: "mission"`; no mission is implemented yet. |
| `questions` | Stable `questionId` | Learner-facing question content: `activityId`, `prompt`, `options`, `explanation`, and `order`. Published question documents must not include `correctOptionId`. |
| `questionAnswers` | Matching `questionId` | **Additional restricted collection.** Stores answer-validation data such as `correctOptionId`. Client rules deny all access; trusted Admin SDK code can read it. |
| `progress` | `${uid}_${topicId}` | One record per user and topic: `userId`, `topicId`, `currentLevel`, `completedActivityIds`, and `updatedAt`. Stage 5 does not adjust `currentLevel`; adaptive difficulty belongs to Stage 6. |
| `attempts` | Unique `attemptId` | A completed submission: `userId`, `activityId`, `topicId`, `score`, `totalQuestions`, `answerResults`, `pointsAwarded`, `rewarded`, and `completedAt`. The document ID is the idempotency key for retries. |
| `badges` | Stable `badgeId` | Badge catalog and criteria: `title`, `description`, `criterionType`, and `criterionValue`. |
| `userBadges` | `${uid}_${badgeId}` | One award per user and badge: `userId`, `badgeId`, and `earnedAt`. The deterministic ID prevents duplicate awards. |

`answerResults` should contain only the minimum needed for learner performance, such as question ID, selected option ID, and whether it was correct. Do not put passwords, OTPs, banking credentials, or personal financial details in learning records.

The `questionAnswers` collection is an intentional addition. Firestore rules cannot hide one field from a readable document. Keeping answer keys apart lets authenticated learners read published question text and options without receiving correct answers. Content and separate answer keys were migrated by the Stage 5.2 seeder; that seed was applied only to the local Firestore emulator using fictional project content. No live Firebase data was seeded.

## Backend and security boundaries

The Functions package uses second-generation Cloud Functions with TypeScript, the Firebase Admin SDK, and declares Node.js 22. Stage 5.2 implemented callable answer validation and transactional attempt/reward processing; the Node.js 22 runtime has not yet been exercised (see Stage 5.3). The callables derive the UID from verified Firebase Auth context, validate against restricted answer records, and write attempts, points, progress, and badges transactionally.

Firestore rules allow authenticated users to read permitted own-user records and published learning content. Clients cannot write attempts, progress, earned badges, or `totalPoints`, publish content, or access `questionAnswers`. A user may create the existing profile shape with zero points and update only basic profile preferences. The Stage 5.3 client-SDK rules suite verifies these access boundaries. Trusted backend/Admin SDK operations bypass Firestore rules, so callable functions perform their own identity and input checks.

Published topics and activities are readable by signed-in users. A question is readable only if its activity is published and its question document has no `correctOptionId`. Unpublished content and all `questionAnswers` are blocked from client access. The rules tests include published and unpublished content cases.

## Confirmed reward policy for a later stage

- First completed attempt of an activity: 10 points per correct answer.
- Scenario completion: 20 additional points once per user per activity.
- Incorrect answers: zero points and no deduction.
- Repeated practice attempts: no additional points.
- Topic badge: once all required activities in that topic are complete.
- Overall badge: once all seven topics are complete.
- Mission completion: 50 points once per user per mission, deferred until an actual mission exists.

Stage 5.1 established the schema and policy; Stage 5.2 implemented reward calculation, badge awards, attempts, and progress writes. Adaptive difficulty is not implemented and belongs to the next planned stage. No mission activity or mission rewards are implemented. Activities remain `available`, not published, pending content approval.

## Local setup and deployment notes

The repository's `firebase.json` configures local Auth, Firestore, and Functions emulators. Functions dependencies were subsequently resolved and installed cleanly with `npm ci`, without legacy peer-dependency handling. Build, unit, rules, and emulator integration results are recorded in the Stage 5.2 and Stage 5.3 reports. The tested Node.js environment was 24; Node.js 22 runtime compatibility remains unverified.

No resources have been deployed. No live Firebase data was seeded or modified. Activities remain unpublished pending content approval. Before any future deployment, follow project and Firebase billing requirements and obtain the required project approval. The Functions package declares Node.js 22, but testing has so far used Node.js 24.14.0; see Stage 5.3 for the dependency engine review.
