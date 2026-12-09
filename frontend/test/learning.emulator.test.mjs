import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

process.env.VITE_FIREBASE_API_KEY = 'fake-api-key';
process.env.VITE_FIREBASE_AUTH_DOMAIN = 'demo-shieldupbuddy.firebaseapp.com';
process.env.VITE_FIREBASE_PROJECT_ID = 'demo-shieldupbuddy';
process.env.VITE_FIREBASE_STORAGE_BUCKET = 'demo-shieldupbuddy.appspot.com';
process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = '123456789';
process.env.VITE_FIREBASE_APP_ID = '1:123456789:web:stage545-test';
process.env.VITE_USE_FIREBASE_EMULATORS = 'true';
process.env.GCLOUD_PROJECT = 'demo-shieldupbuddy';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth: getAdminAuth } = require('firebase-admin/auth');
const adminApp = initializeApp({ projectId: 'demo-shieldupbuddy' }, `stage545-frontend-test-${Date.now()}`);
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
  await firestoreApi.setDoc(firestoreApi.doc(firebase.db, 'users', learner.uid), {
    displayName: 'Temporary Stage 5.4.5 Learner',
    textSize: 'normal',
    totalPoints: 0,
    createdAt: firestoreApi.serverTimestamp(),
  });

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
  assert.ok(progress.badges.some((badge) => badge.id === 'topic-phone'));
});
