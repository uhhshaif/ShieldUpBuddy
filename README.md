# ShieldUpBuddy — AP1 Prototype

ShieldUpBuddy is a React web prototype for cybersecurity awareness learning designed for elderly Malaysians. It covers seven topics and uses fictional learning content. It is an educational application, not a real-time scam detection or protection system.

## Current implementation status

- **Implemented:** React frontend, Firebase Authentication, Firestore integration, second-generation Cloud Functions for answer validation and reward processing, local content seeding, and Firestore security rules.
- **Tested locally:** Authentication and dashboard flow; Functions build and unit tests; emulator integration; Firestore rules tests. See [Stage 5.2](documentation/STAGE_5_2_IMPLEMENTATION.md) and [Stage 5.3](documentation/STAGE_5_3_VERIFICATION.md) for scope and results.
- **Not deployed:** No production deployment has occurred. No live Firebase data was seeded or modified.
- **Not yet implemented:** Missions, AI content generation/validation workflow, adaptive difficulty, and AP2 participant evaluation. These remain within their project scope and stages in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

Activities in the local content remain `available` and unpublished pending content approval. Learners can see the seven topics on the dashboard, but the published activity flow remains gated by publication status.

## Run the frontend

Open the `ShieldUpBuddy` project folder in VS Code, then run:

```bash
cd frontend
npm install
npm run dev
```

Use the local URL printed by Vite (normally `http://localhost:5173`). For local Firebase-backed development, use the example environment configuration and emulator setup described in `firebase.json` and the Stage 5 documentation. Do not put production secrets in frontend environment variables.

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
