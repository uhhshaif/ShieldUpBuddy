# ShieldUpBuddy — AP1 Prototype

ShieldUpBuddy is a React web prototype for cybersecurity awareness learning designed for elderly Malaysians. It covers seven topics and uses fictional learning content. It is an educational application, not a real-time scam detection or protection system.

## Current implementation status

- **Implemented:** React frontend, Firebase Authentication, Firestore integration, second-generation Cloud Functions for answer validation and reward processing, local content seeding, and Firestore security rules.
- **Tested locally:** Authentication and dashboard flow; Functions build and unit tests; emulator integration; Firestore rules tests. See [Stage 5.2](documentation/STAGE_5_2_IMPLEMENTATION.md) and [Stage 5.3](documentation/STAGE_5_3_VERIFICATION.md) for scope and results.
- **Not deployed:** No production deployment has occurred. No live Firebase data was seeded or modified.
- **Not yet implemented:** Missions, AI content generation/validation workflow, adaptive difficulty, and AP2 participant evaluation. These remain within their project scope and stages in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

Activities in the local content remain `available` and unpublished pending content approval. Learners can see the seven topics on the dashboard, but the published activity flow remains gated by publication status.

## Run the cloud-connected development app

Install dependencies once, from the `ShieldUpBuddy` project folder:

```bash
npm --prefix frontend install
npm --prefix functions ci
```

Copy `frontend/.env.example` to `frontend/.env` and add the Web app config from Firebase Console → Project settings → General → Your apps. Cloud mode is the default. The Firebase web app config identifies the project; it does not grant administrator access.

Start the full app from the `ShieldUpBuddy` project folder:

```bash
npm run dev
```

This starts only the Vite frontend, normally at `http://localhost:5173`, connected to the Firebase project in `frontend/.env`. Cloud Auth, Firestore rules, deployed Functions, and learning content must be configured in that Firebase project. This command does not deploy code or write content to Firebase.

The project currently has no documented cloud deployment. In particular, quiz validation and progress rewards depend on the Cloud Functions in `functions/`; they will not work in the cloud until those functions and the Firestore rules are deployed. Learning content also needs to be reviewed and added to the cloud database before activities appear.

## Optional local emulator workflow

To run the local Auth, Firestore and Functions emulators with the frontend, use:

```bash
npm run dev:local
```

This uses the fixed demo project ID `demo-shieldupbuddy`. The emulators import `.local/emulator-data` on startup and export to that directory on a clean Ctrl+C shutdown. The directory stores local authentication accounts and Firestore documents and is ignored by Git.

In a second terminal, seed the static learning content while the app is running:

```bash
npm run seed:content:dry-run
npm run seed:content:local
```

The first command validates the seven topics, seven activities, 21 questions, 21 restricted answer keys and eight badge definitions without writing data. The second writes those documents to the local emulator only and publishes all seven activities for the prototype. It does not modify user profiles or learning records. Refresh the browser after seeding.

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

Completed quiz attempts can be repeated for practice. The first scenario completion awards 20 bonus points, and each improvement to the best score awards 10 points per newly correct answer; unchanged or lower scores award no points. The progress screen shows best score, percentage, latest score, attempts, and historical correct answers separately. A quiz submission reuses its attempt ID on save retries so an uncertain response cannot award the same improvement twice. Learner-readable attempt summaries omit submitted choices and per-question correctness; that idempotency data is kept in backend-only attempt details. Answer feedback is limited server-side to 30 checks per authenticated user in any moving 60-second window; this lightweight per-account throttle does not prevent coordinated abuse across accounts.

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
