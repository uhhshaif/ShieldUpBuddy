import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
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
let functionsApi;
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
  functionsApi = await vite.ssrLoadModule('firebase/functions');
});

after(async () => {
  if (learner) {
    for (const collectionName of ['attempts', 'attemptDetails', 'progress', 'userBadges']) {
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
  assert.equal(topics.length, 7, 'the emulator should expose all seven active learning topics');
  assert.ok(topics.every((topic) => typeof topic.title === 'string' && topic.active === true));
  // A learner account is not an admin: the backend refuses the generation tools
  // even though any client can try to call them. The invalid difficulty keeps
  // this request away from the AI provider even if authorization were ever broken.
  const callAdminTool = (name, data) => functionsApi.httpsCallable(firebase.functions, name)(data);
  await assert.rejects(callAdminTool('getQuestionGenerationStatus', {}), { code: 'functions/permission-denied' });
  await assert.rejects(callAdminTool('generateQuestionSet', { topicId: 'phone', difficulty: 'adaptive' }), { code: 'functions/permission-denied' });
  const phone = topics.find((topic) => topic.id === 'phone');
  assert.ok(phone, 'scoped local seed must provide the phone topic');
  // Either the original handwritten Easy set or its AI-generated replacement.
  const activity = phone.activities.find((item) => item.difficulty === 'easy');
  assert.ok(activity, 'the phone topic must provide a published Easy activity');
  assert.equal(activity.status, 'published');
  const phoneTopic = (await adminDb.collection('topics').doc('phone').get()).data();
  const completesTopic = phoneTopic.requiredActivityIds.length === 1 && phoneTopic.requiredActivityIds[0] === activity.id;

  for (const topic of topics) {
    assert.ok(topic.activities.length > 0, `${topic.id} should have a published activity`);
    for (const publishedActivity of topic.activities) {
      assert.equal(publishedActivity.status, 'published');
      const loadedQuestions = await learning.loadActivityQuestions(publishedActivity.id, publishedActivity.questionIds);
      assert.deepEqual(loadedQuestions.map((question) => question.id), publishedActivity.questionIds);
      assert.ok(loadedQuestions.every((question) => !Object.hasOwn(question, 'correctOptionId')));
      const restrictedAnswers = await Promise.all(
        publishedActivity.questionIds.map((questionId) => adminDb.collection('questionAnswers').doc(questionId).get()),
      );
      assert.ok(restrictedAnswers.every((answer, index) => answer.exists
        && loadedQuestions[index].options.some((option) => option.id === answer.data().correctOptionId)));
    }
  }

  const emptyProgress = await learning.loadLearningProgress(learner.uid, topics);
  assert.equal(emptyProgress.profileExists, true);
  assert.equal(emptyProgress.totalPoints, 0);
  assert.deepEqual(emptyProgress.attempts, [], 'a new learner with no attempts should load an empty history');
  assert.equal(emptyProgress.completedTopics, 0);

  const questions = await learning.loadActivityQuestions(activity.id, activity.questionIds);
  assert.deepEqual(questions.map((question) => question.id), activity.questionIds);
  assert.ok(questions.every((question) => question.activityId === activity.id));
  assert.ok(questions.every((question) => !Object.hasOwn(question, 'correctOptionId')));

  await assert.rejects(learning.loadActivityQuestions(activity.id, ['missing-question']));
  await assert.rejects(learning.loadActivityQuestions('different-activity', activity.questionIds), /different activity/i);

  // Like the app: the server draws this attempt's questions from the level's bank (5 of 15),
  // and only those can be checked and submitted.
  const draw = await learning.startActivityAttempt(activity.id);
  const questionCount = activity.questionsPerAttempt ?? activity.questionIds.length;
  assert.equal(draw.questionIds.length, questionCount);
  assert.ok(draw.questionIds.every((questionId) => activity.questionIds.includes(questionId)));
  const notDrawn = activity.questionIds.find((questionId) => !draw.questionIds.includes(questionId));
  if (notDrawn) {
    await assert.rejects(
      learning.checkActivityAnswer({ activityId: activity.id, questionId: notDrawn, selectedOptionId: 'any' }),
      { code: 'functions/failed-precondition' },
      'a question outside the current draw must be refused',
    );
  }
  const drawnQuestions = questions.filter((question) => draw.questionIds.includes(question.id));
  const answerKeys = await Promise.all(drawnQuestions.map((question) => adminDb.collection('questionAnswers').doc(question.id).get()));
  const answers = drawnQuestions.map((question, index) => ({
    questionId: question.id,
    selectedOptionId: answerKeys[index].data().correctOptionId,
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
    attemptId: draw.attemptId,
    answers,
  });
  assert.equal(result.score, questionCount);
  assert.equal(result.totalQuestions, questionCount);
  assert.equal(result.pointsAwarded, questionCount * 10 + 20);
  assert.deepEqual(result.newBadgeIds, completesTopic ? ['topic-phone'] : []);

  const progress = await learning.loadLearningProgress(learner.uid, topics);
  assert.equal(progress.totalPoints, questionCount * 10 + 20);
  const phoneProgress = progress.topicProgress.find((item) => item.topicId === 'phone');
  assert.equal(phoneProgress.complete, completesTopic);
  assert.deepEqual(phoneProgress.completedRequiredActivityIds, phoneTopic.requiredActivityIds.includes(activity.id) ? [activity.id] : []);
  assert.equal(progress.attempts.length, 1);
  const activityProgress = progress.activityProgress.find((item) => item.activityId === activity.id);
  assert.equal(activityProgress.bestScore, questionCount);
  assert.equal(activityProgress.bestPercentage, 100);
  assert.equal(activityProgress.attemptCount, 1);
  assert.equal(activityProgress.latestScore, questionCount);
  assert.equal(activityProgress.historicalCorrect, questionCount);
  assert.equal(activityProgress.historicalQuestions, questionCount);
  assert.equal(progress.badges.some((badge) => badge.id === 'topic-phone'), completesTopic);
});
