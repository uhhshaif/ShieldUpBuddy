import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const emulatorHost = process.env.FIREBASE_EMULATOR_HOST || '127.0.0.1';
const firestorePort = process.env.FIRESTORE_EMULATOR_PORT || '8080';
const authPort = process.env.AUTH_EMULATOR_PORT || '9099';
process.env.VITE_FIREBASE_API_KEY = 'fake-api-key';
process.env.VITE_FIREBASE_USE_EMULATORS = 'true';
process.env.VITE_FIREBASE_AUTH_DOMAIN = `${projectId}.firebaseapp.com`;
process.env.VITE_FIREBASE_PROJECT_ID = projectId;
process.env.VITE_FIREBASE_STORAGE_BUCKET = `${projectId}.appspot.com`;
process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = '123456789';
process.env.VITE_FIREBASE_APP_ID = '1:123456789:web:stage545-test';
process.env.VITE_FIREBASE_EMULATOR_HOST = emulatorHost;
process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT = authPort;
process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT = firestorePort;
process.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT = process.env.FUNCTIONS_EMULATOR_PORT || '5001';
process.env.GCLOUD_PROJECT = projectId;
process.env.FIRESTORE_EMULATOR_HOST = `${emulatorHost}:${firestorePort}`;
process.env.FIREBASE_AUTH_EMULATOR_HOST = `${emulatorHost}:${authPort}`;

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth: getAdminAuth } = require('firebase-admin/auth');
const adminApp = initializeApp({ projectId }, `stage545-frontend-test-${Date.now()}`);
const adminDb = getFirestore(adminApp);
const adminAuth = getAdminAuth(adminApp);

let vite;
let firebase;
let authApi;
let firestoreApi;
let learning;
let learner;

before(async () => {
  vite = await createServer({
    configFile: false,
    root: process.cwd(),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  firebase = await vite.ssrLoadModule('/src/firebase.js');
  authApi = await vite.ssrLoadModule('firebase/auth');
  firestoreApi = await vite.ssrLoadModule('firebase/firestore');
  learning = await vite.ssrLoadModule('/src/data/learning.js');
});

after(async () => {
  if (learner) {
    for (const collectionName of ['attempts', 'progress', 'userBadges']) {
      const records = await adminDb.collection(collectionName).where('userId', '==', learner.uid).get();
      if (!records.empty) {
        const batch = adminDb.batch();
        records.docs.forEach((record) => batch.delete(record.ref));
        await batch.commit();
      }
    }
    await adminDb.collection('users').doc(learner.uid).delete();
    await adminAuth.deleteUser(learner.uid);
  }
  if (firebase) {
    await authApi.signOut(firebase.auth);
    await firestoreApi.terminate(firebase.db);
  }
  await vite?.close();
  await adminApp.delete();
});

test('frontend loads questions by activity questionIds and completes the learner flow', async () => {
  const credential = await authApi.createUserWithEmailAndPassword(
    firebase.auth,
    `stage545-${randomUUID()}@example.test`,
    `Temp-${randomUUID()}!`,
  );
  learner = credential.user;
  const profile = await learning.ensureUserProfile(learner.uid, {
    displayName: 'Temporary Stage 5.4.5 Learner',
    textSize: 'large',
  });
  assert.equal(profile.displayName, 'Temporary Stage 5.4.5 Learner');
  assert.equal(profile.textSize, 'large');
  await learning.ensureUserProfile(learner.uid, { displayName: 'A different name', textSize: 'normal' });
  let storedProfile = await adminDb.collection('users').doc(learner.uid).get();
  assert.equal(storedProfile.data().displayName, 'Temporary Stage 5.4.5 Learner', 'profile repair must not replace existing profile fields');
  assert.equal(storedProfile.data().totalPoints, 0);
  await learning.saveReadingPreference(learner.uid, 'extra');
  storedProfile = await adminDb.collection('users').doc(learner.uid).get();
  assert.equal(storedProfile.data().textSize, 'extra');

  const topics = await learning.loadTopics();
  const phone = topics.find((topic) => topic.id === 'phone');
  assert.ok(phone, 'scoped local seed must provide the phone topic');
  const activity = phone.activities.find((item) => item.id === 'phone-call-quiz');
  assert.ok(activity, 'scoped local seed must provide the reviewed phone activity');

  const questions = await learning.loadActivityQuestions(activity.id, activity.questionIds);
  assert.deepEqual(questions.map((question) => question.id), activity.questionIds);
  assert.ok(questions.every((question) => question.activityId === activity.id));
  assert.ok(questions.every((question) => !Object.hasOwn(question, 'correctOptionId')));

  await assert.rejects(learning.loadActivityQuestions(activity.id, ['missing-question']));
  await assert.rejects(learning.loadActivityQuestions('different-activity', activity.questionIds), /different activity/i);

  const answerKeys = JSON.parse(await readFile(new URL('../../functions/scripts/questionAnswers.json', import.meta.url), 'utf8'));
  const answers = questions.map((question) => ({
    questionId: question.id,
    selectedOptionId: answerKeys[question.id],
  }));
  for (const answer of answers) {
    const feedback = await learning.checkActivityAnswer({
      activityId: activity.id,
      questionId: answer.questionId,
      selectedOptionId: answer.selectedOptionId,
    });
    assert.equal(feedback.isCorrect, true);
    assert.equal(typeof feedback.explanation, 'string');
    assert.ok(!Object.hasOwn(feedback, 'correctOptionId'));
  }

  const result = await learning.submitActivityAttempt({
    activityId: activity.id,
    attemptId: `stage545-${randomUUID()}`,
    answers,
  });
  assert.equal(result.score, 3);
  assert.equal(result.totalQuestions, 3);
  assert.equal(result.pointsAwarded, 50);
  assert.deepEqual(result.newBadgeIds, ['topic-phone']);

  const progress = await learning.loadLearningProgress(learner.uid, topics);
  assert.equal(progress.totalPoints, 50);
  assert.equal(progress.topicProgress.find((item) => item.topicId === 'phone').complete, true);
  assert.equal(progress.attempts.length, 1);
  const activityProgress = progress.activityProgress.find((item) => item.activityId === activity.id);
  assert.equal(activityProgress.bestScore, 3);
  assert.equal(activityProgress.bestPercentage, 100);
  assert.equal(activityProgress.attemptCount, 1);
  assert.equal(activityProgress.latestScore, 3);
  assert.equal(activityProgress.historicalCorrect, 3);
  assert.equal(activityProgress.historicalQuestions, 3);
  assert.ok(progress.badges.some((badge) => badge.id === 'topic-phone'));
});
