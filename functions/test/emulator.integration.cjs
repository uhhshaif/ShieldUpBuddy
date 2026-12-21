const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const app = initializeApp({ projectId }, `stage52-emulator-${Date.now()}`);
const db = getFirestore(app);
const emulatorHost = process.env.FIREBASE_EMULATOR_HOST || '127.0.0.1';
const functionsPort = process.env.FUNCTIONS_EMULATOR_PORT || '5001';
const authPort = process.env.AUTH_EMULATOR_PORT || '9099';
const baseUrl = `http://${emulatorHost}:${functionsPort}/${projectId}/us-central1`;
const authUrl = `http://${emulatorHost}:${authPort}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`;
const suffix = `${Date.now()}`;
const activityId = `scenario-${suffix}`;
const questionIds = [1, 2, 3].map((number) => `q${number}-${suffix}`);
const optionIds = questionIds.map((_, index) => [`correct${index}-${suffix}`, `wrong${index}-${suffix}`]);

async function createLearner(withProfile = true) {
  const response = await fetch(authUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const responseBody = await response.text();
  assert.equal(response.ok, true, `Auth emulator sign up failed: ${responseBody}`);
  const identity = JSON.parse(responseBody);
  if (withProfile) {
    await db.collection('users').doc(identity.localId).create({
      displayName: 'Emulator Learner', textSize: 'normal', totalPoints: 0, createdAt: FieldValue.serverTimestamp(),
    });
  }
  return identity;
}

async function call(name, token, data) {
  const response = await fetch(`${baseUrl}/${name}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ data }),
  });
  return { status: response.status, body: await response.json() };
}

async function seedContent() {
  const topics = ['phone', 'phishing', 'shopping', 'relationship', 'investment', 'family', 'passwords'];
  for (const topicId of topics) {
    await db.collection('topics').doc(topicId).set({
      active: true,
      requiredActivityIds: topicId === 'phone' ? [activityId] : [`not-completed-${topicId}`],
    });
  }
  await db.collection('activities').doc(activityId).set({
    topicId: 'phone', type: 'scenario-quiz', status: 'published', questionIds,
  });
  for (let index = 0; index < questionIds.length; index += 1) {
    await db.collection('questions').doc(questionIds[index]).set({
      activityId,
      options: [
        { id: optionIds[index][0], text: 'Fictional safe option' },
        { id: optionIds[index][1], text: 'Fictional unsafe option' },
      ],
      explanation: 'This is a fictional learning example.',
    });
    await db.collection('questionAnswers').doc(questionIds[index]).set({ correctOptionId: optionIds[index][0] });
  }
  await db.collection('badges').doc('topic-phone').set({ title: 'Phone topic learner' });
}

test('callables enforce validation and award a first completion once under retry and concurrency', async () => {
  await seedContent();
  const learner = await createLearner();
  const correctAnswers = questionIds.map((questionId, index) => ({ questionId, selectedOptionId: optionIds[index][0] }));

  const unauthorizedCoverage = await call('getQuestionGenerationStatus', null, {});
  assert.equal(unauthorizedCoverage.body.error.status, 'UNAUTHENTICATED');
  const unauthorizedDraft = await call('generateQuestionSet', null, { topicId: 'phone', difficulty: 'easy' });
  assert.equal(unauthorizedDraft.body.error.status, 'UNAUTHENTICATED');
  // Learners are not reviewers: they are denied before input validation
  // (reviewer validation paths are covered in reviewerAuth.emulator.cjs).
  const learnerCoverage = await call('getQuestionGenerationStatus', learner.idToken, {});
  assert.equal(learnerCoverage.body.error.status, 'PERMISSION_DENIED');
  const invalidDraftRequest = await call('generateQuestionSet', learner.idToken, { topicId: 'unknown-topic', difficulty: 'easy' });
  assert.equal(invalidDraftRequest.body.error.status, 'PERMISSION_DENIED');
  const invalidDraftDifficulty = await call('generateQuestionSet', learner.idToken, { topicId: 'phone', difficulty: 'adaptive' });
  assert.equal(invalidDraftDifficulty.body.error.status, 'PERMISSION_DENIED');

  const unchecked = await call('checkActivityAnswer', learner.idToken, {
    activityId, questionId: questionIds[0], selectedOptionId: optionIds[0][1],
  });
  assert.equal(unchecked.body.result.isCorrect, false);
  assert.equal(Object.hasOwn(unchecked.body.result, 'correctOptionId'), false);

  const firstAttemptId = `attempt-${suffix}`;
  const first = await call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: firstAttemptId, answers: correctAnswers,
  });
  assert.equal(first.body.result.score, 3);
  assert.equal(first.body.result.pointsAwarded, 50);
  assert.equal(first.body.result.totalPoints, 50);
  assert.deepEqual(first.body.result.newBadgeIds, ['topic-phone']);

  const replay = await call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: firstAttemptId, answers: correctAnswers,
  });
  assert.equal(replay.body.result.replayed, true);
  assert.equal(replay.body.result.pointsAwarded, 50);
  assert.equal(Object.hasOwn(replay.body.result, 'correctOptionId'), false);

  const originalAttempt = (await db.collection('attempts').doc(firstAttemptId).get()).data();
  assert.equal(Object.hasOwn(originalAttempt, 'answerResults'), false);
  const privateAttemptDetails = (await db.collection('attemptDetails').doc(firstAttemptId).get()).data();
  assert.equal(privateAttemptDetails.answerResults.length, 3);
  const pointsBeforeCrossActivityRetry = (await db.collection('users').doc(learner.localId).get()).data().totalPoints;
  const crossActivityRetry = await call('submitActivityAttempt', learner.idToken, {
    activityId: `other-activity-${suffix}`, attemptId: firstAttemptId, answers: correctAnswers,
  });
  assert.equal(crossActivityRetry.body.error.status, 'FAILED_PRECONDITION');
  assert.match(crossActivityRetry.body.error.message, /different activity/i);
  const attemptAfterCrossActivityRetry = (await db.collection('attempts').doc(firstAttemptId).get()).data();
  assert.equal(attemptAfterCrossActivityRetry.activityId, originalAttempt.activityId);
  assert.equal(attemptAfterCrossActivityRetry.score, originalAttempt.score);
  assert.equal(attemptAfterCrossActivityRetry.pointsAwarded, originalAttempt.pointsAwarded);
  assert.equal(Object.hasOwn(attemptAfterCrossActivityRetry, 'answerResults'), false);
  assert.equal((await db.collection('users').doc(learner.localId).get()).data().totalPoints, pointsBeforeCrossActivityRetry);

  const changedRetry = await call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: firstAttemptId,
    answers: questionIds.map((questionId, index) => ({ questionId, selectedOptionId: optionIds[index][1] })),
  });
  assert.equal(changedRetry.body.error.status, 'FAILED_PRECONDITION');

  const concurrent = await Promise.all(['left', 'right'].map((label) => call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: `attempt-${suffix}-${label}`, answers: correctAnswers,
  })));
  assert.deepEqual(concurrent.map((item) => item.body.result.pointsAwarded).sort(), [0, 0]);
  assert.equal((await db.collection('users').doc(learner.localId).get()).data().totalPoints, 50);
  assert.equal((await db.collection('userBadges').where('userId', '==', learner.localId).get()).size, 1);

  const practiceLearner = await createLearner();
  const allWrong = questionIds.map((questionId, index) => ({ questionId, selectedOptionId: optionIds[index][1] }));
  const wrongFirstAttempt = await call('submitActivityAttempt', practiceLearner.idToken, {
    activityId, attemptId: `attempt-wrong-${suffix}`, answers: allWrong,
  });
  assert.equal(wrongFirstAttempt.body.result.score, 0);
  assert.equal(wrongFirstAttempt.body.result.pointsAwarded, 0, 'below the pass mark: no bonus, no answer points');
  assert.equal(wrongFirstAttempt.body.result.passed, false);
  assert.equal(wrongFirstAttempt.body.result.levelCompleted, false);
  assert.equal(wrongFirstAttempt.body.result.totalPoints, 0);
  assert.deepEqual((await db.collection('progress').doc(`${practiceLearner.localId}_phone`).get()).data().completedActivityIds, [], 'a failed attempt does not complete the level');

  const improvedAnswers = questionIds.map((questionId, index) => ({
    questionId, selectedOptionId: index < 2 ? optionIds[index][0] : optionIds[index][1],
  }));
  const improved = await call('submitActivityAttempt', practiceLearner.idToken, {
    activityId, attemptId: `attempt-improved-${suffix}`, answers: improvedAnswers,
  });
  assert.equal(improved.body.result.score, 2);
  assert.equal(improved.body.result.passed, true, '2 of 3 meets the 60% pass mark');
  assert.equal(improved.body.result.answerPoints, 20);
  assert.equal(improved.body.result.passBonus, 20);
  assert.equal(improved.body.result.pointsAwarded, 40, 'two new correct answers plus the first-pass bonus');
  assert.equal(improved.body.result.levelCompleted, true);
  const perfectAnswers = questionIds.map((questionId, index) => ({ questionId, selectedOptionId: optionIds[index][0] }));
  const perfectRetry = await call('submitActivityAttempt', practiceLearner.idToken, {
    activityId, attemptId: `attempt-perfect-retry-${suffix}`, answers: perfectAnswers,
  });
  assert.equal(perfectRetry.body.result.score, 3);
  assert.equal(perfectRetry.body.result.pointsAwarded, 10);
  const sameScoreRetry = await call('submitActivityAttempt', practiceLearner.idToken, {
    activityId, attemptId: `attempt-same-score-${suffix}`, answers: perfectAnswers,
  });
  assert.equal(sameScoreRetry.body.result.pointsAwarded, 0);
  const lower = await call('submitActivityAttempt', practiceLearner.idToken, {
    activityId, attemptId: `attempt-lower-${suffix}`, answers: allWrong,
  });
  assert.equal(lower.body.result.pointsAwarded, 0);
  const progress = (await db.collection('progress').doc(`${practiceLearner.localId}_phone`).get()).data();
  assert.equal(progress.bestScores[activityId], 3);
  assert.equal((await db.collection('users').doc(practiceLearner.localId).get()).data().totalPoints, 50);

  const invalidBestLearner = await createLearner();
  await db.collection('progress').doc(`${invalidBestLearner.localId}_phone`).set({
    userId: invalidBestLearner.localId, topicId: 'phone', completedActivityIds: [], bestScores: { [activityId]: 4 },
  });
  const invalidBest = await call('submitActivityAttempt', invalidBestLearner.idToken, {
    activityId, attemptId: `attempt-invalid-best-${suffix}`, answers: correctAnswers,
  });
  assert.equal(invalidBest.body.error.status, 'FAILED_PRECONDITION');

  const otherActivityId = `other-required-${suffix}`;
  await db.collection('activities').doc(otherActivityId).set({
    topicId: 'phone', type: 'quiz', status: 'published', questionIds: [`other-q1-${suffix}`, `other-q2-${suffix}`],
  });
  await db.collection('topics').doc('phone').update({ requiredActivityIds: [activityId, otherActivityId] });
  await db.collection('progress').doc(`${invalidBestLearner.localId}_phone`).set({
    userId: invalidBestLearner.localId, topicId: 'phone', completedActivityIds: [], bestScores: { [otherActivityId]: 3 },
  });
  const invalidOtherBest = await call('submitActivityAttempt', invalidBestLearner.idToken, {
    activityId, attemptId: `attempt-invalid-other-best-${suffix}`, answers: correctAnswers,
  });
  assert.equal(invalidOtherBest.body.error.status, 'FAILED_PRECONDITION');
  await db.collection('topics').doc('phone').update({ requiredActivityIds: [activityId] });

  const rateLearner = await createLearner();
  const rapidChecks = [];
  for (let index = 0; index < 31; index += 1) {
    rapidChecks.push(await call('checkActivityAnswer', rateLearner.idToken, {
      activityId, questionId: questionIds[0], selectedOptionId: optionIds[0][0],
    }));
  }
  assert.ok(rapidChecks.slice(0, 30).every((item) => item.body.result?.isCorrect === true));
  assert.equal(rapidChecks[30].body.error?.status, 'RESOURCE_EXHAUSTED');

  const malformed = await call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: `attempt-bad-${suffix}`,
    answers: [correctAnswers[0], correctAnswers[0], correctAnswers[2]],
  });
  assert.equal(malformed.body.error.status, 'INVALID_ARGUMENT');

  const invalidOption = await call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: `attempt-invalid-option-${suffix}`,
    answers: [{ ...correctAnswers[0], selectedOptionId: `not-an-option-${suffix}` }, ...correctAnswers.slice(1)],
  });
  assert.equal(invalidOption.body.error.status, 'INVALID_ARGUMENT');

  await db.collection('activities').doc(activityId).update({ status: 'available' });
  const unpublished = await call('submitActivityAttempt', learner.idToken, {
    activityId, attemptId: `attempt-unpublished-${suffix}`, answers: correctAnswers,
  });
  assert.equal(unpublished.body.error.status, 'FAILED_PRECONDITION');
  await db.collection('activities').doc(activityId).update({ status: 'published' });

  const noProfile = await createLearner(false);
  const missingProfile = await call('submitActivityAttempt', noProfile.idToken, {
    activityId, attemptId: `attempt-no-profile-${suffix}`, answers: correctAnswers,
  });
  assert.equal(missingProfile.body.error.status, 'FAILED_PRECONDITION');
  assert.match(missingProfile.body.error.message, /profile is missing/i);

  const anonymous = await call('submitActivityAttempt', null, {
    activityId, attemptId: `attempt-anon-${suffix}`, answers: correctAnswers,
  });
  assert.equal(anonymous.body.error.status, 'UNAUTHENTICATED');
});
