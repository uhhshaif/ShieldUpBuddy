// Reward and history safety when generated sets replace the starter Easy sets and
// add Medium and Hard. Uses the real submitActivityAttempt Function on a throwaway
// emulator and MOCK Gemini responses (labelled mock-generated).
const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { runGenerationForSet } = require('../lib/questionSetGeneration.js');
const { mockProvider } = require('./fixtures/mockGemini.cjs');
const { requireThrowawayEmulator, resetGeneratedContent, seedTopicsWithLegacyEasy, fakeClock, learnerRecords } = require('./fixtures/emulatorSeed.cjs');

requireThrowawayEmulator();
const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const app = initializeApp({ projectId }, `question-set-rewards-${Date.now()}`);
const db = getFirestore(app);
const host = process.env.FIREBASE_EMULATOR_HOST || '127.0.0.1';
const baseUrl = `http://${host}:${process.env.FUNCTIONS_EMULATOR_PORT || '5001'}/${projectId}/us-central1`;
const authUrl = `http://${host}:${process.env.AUTH_EMULATOR_PORT || '9099'}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`;
const suffix = `${Date.now()}`;
const HOUR = 3_600_000;

async function createLearner() {
  const response = await fetch(authUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
  const identity = await response.json();
  assert.ok(response.ok, JSON.stringify(identity));
  await db.collection('users').doc(identity.localId).create({ displayName: 'Fixture Learner', textSize: 'normal', totalPoints: 0, createdAt: FieldValue.serverTimestamp() });
  return identity;
}

let attemptCounter = 0;
async function submit(learner, activityId, correctCount, { expectError } = {}) {
  attemptCounter += 1;
  const activity = (await db.collection('activities').doc(activityId).get()).data();
  const answers = activity.questionIds.map((questionId, index) => ({ questionId, selectedOptionId: index < correctCount ? (activity.source === 'mock-generated' ? 'pause-check' : 'safe') : (activity.source === 'mock-generated' ? 'pay-now' : 'unsafe') }));
  const response = await fetch(`${baseUrl}/submitActivityAttempt`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${learner.idToken}` },
    body: JSON.stringify({ data: { activityId, attemptId: `rewards-${suffix}-${attemptCounter}`, answers } }),
  });
  const body = await response.json();
  if (expectError) {
    assert.equal(body.error?.status, expectError, JSON.stringify(body));
    return body.error;
  }
  assert.ok(body.result, `submission failed: ${JSON.stringify(body.error)}`);
  return body.result;
}

const badgeIds = (records) => records.userBadges.map(([, data]) => data.badgeId).sort();
const required = async (topicId) => (await db.collection('topics').doc(topicId).get()).data().requiredActivityIds;

test('replacing Easy and adding Medium and Hard keep history, points and badges correct', async () => {
  await resetGeneratedContent(db);
  const legacy = await seedTopicsWithLegacyEasy(db, `rw${suffix}`);
  const legacyEasy = legacy.phone.activityId;
  const clock = fakeClock();
  const publish = async (difficulty) => {
    clock.advance(HOUR + 1); // stay inside the unchanged three-per-hour limit
    return runGenerationForSet(db, { uid: 'admin-rewards', request: { topicId: 'phone', difficulty, regenerate: false }, provider: mockProvider().provider, source: 'mock-generated', now: clock.now });
  };

  // An existing learner completed the hand-written starter set and holds badges.
  const veteran = await createLearner();
  const starter = await submit(veteran, legacyEasy, 3);
  assert.equal(starter.pointsAwarded, 50);
  assert.deepEqual(starter.newBadgeIds, ['topic-phone']);
  await db.collection('userBadges').doc(`${veteran.localId}_all-topics`).create({ userId: veteran.localId, badgeId: 'all-topics', earnedAt: FieldValue.serverTimestamp() });
  const veteranBefore = await learnerRecords(db, veteran.localId);

  // Publishing the generated Easy set archives the starter set and changes no learner record.
  const easy = await publish('easy');
  assert.deepEqual(easy.archivedActivityIds, [legacyEasy]);
  assert.deepEqual(await required('phone'), ['ai-phone-easy-v1']);
  assert.deepEqual(await learnerRecords(db, veteran.localId), veteranBefore, 'users, progress, attempts, details and badges are untouched');
  assert.equal((await db.collection('activities').doc(legacyEasy).get()).data().status, 'archived');

  // The archived set's saved best score does not block new submissions.
  const easyResult = await submit(veteran, 'ai-phone-easy-v1', 5);
  assert.equal(easyResult.pointsAwarded, 70, '5 new correct answers x 10 + the one-time 20 bonus for this new activity');
  assert.deepEqual(easyResult.newBadgeIds, [], 'the topic badge is never awarded twice');
  assert.equal(easyResult.totalPoints, 120);
  assert.equal((await submit(veteran, 'ai-phone-easy-v1', 5)).pointsAwarded, 0, 'repeating the same score earns nothing');
  assert.equal((await submit(veteran, 'ai-phone-easy-v1', 1)).pointsAwarded, 0, 'a lower score never deducts');
  await submit(veteran, legacyEasy, 3, { expectError: 'FAILED_PRECONDITION' });
  const veteranAfterEasy = await learnerRecords(db, veteran.localId);
  assert.deepEqual(badgeIds(veteranAfterEasy), ['all-topics', 'topic-phone']);
  const progress = veteranAfterEasy.progress[0][1];
  assert.deepEqual(progress.bestScores, { [legacyEasy]: 3, 'ai-phone-easy-v1': 5 }, 'the starter score is kept as history');
  assert.ok(progress.completedActivityIds.includes(legacyEasy));
  assert.ok(veteranAfterEasy.attempts.some(([, attempt]) => attempt.activityId === legacyEasy), 'the original attempt is kept');

  // Medium and Hard: requirements grow with each published level; earned records never change.
  await publish('medium');
  assert.deepEqual(await required('phone'), ['ai-phone-easy-v1', 'ai-phone-medium-v1']);
  await publish('hard');
  assert.deepEqual(await required('phone'), ['ai-phone-easy-v1', 'ai-phone-medium-v1', 'ai-phone-hard-v1']);
  assert.deepEqual(await learnerRecords(db, veteran.localId), veteranAfterEasy);

  // A new learner can choose any level in any order; the badge comes once, when all three are done.
  const newcomer = await createLearner();
  const hardFirst = await submit(newcomer, 'ai-phone-hard-v1', 4);
  assert.equal(hardFirst.pointsAwarded, 60);
  assert.deepEqual(hardFirst.newBadgeIds, []);
  assert.equal((await submit(newcomer, 'ai-phone-easy-v1', 3)).pointsAwarded, 50);
  const mediumLast = await submit(newcomer, 'ai-phone-medium-v1', 5);
  assert.equal(mediumLast.pointsAwarded, 70);
  assert.deepEqual(mediumLast.newBadgeIds, ['topic-phone']);
  const improved = await submit(newcomer, 'ai-phone-hard-v1', 5);
  assert.equal(improved.pointsAwarded, 10, 'only the newly achieved correct answer earns points');
  assert.deepEqual(improved.newBadgeIds, []);
  assert.equal((await db.collection('userBadges').where('userId', '==', newcomer.localId).get()).size, 1);

  // Pass mark: a level counts only at 3 of 5 or better, and the badge needs all three levels passed.
  const learner = await createLearner();
  const progressOf = async () => (await db.collection('progress').doc(`${learner.localId}_phone`).get()).data();
  await submit(learner, 'ai-phone-easy-v1', 5);
  await submit(learner, 'ai-phone-medium-v1', 4);
  const hardFail = await submit(learner, 'ai-phone-hard-v1', 2);
  assert.equal(hardFail.passed, false);
  assert.equal(hardFail.pointsAwarded, 20, '2 correct answers still earn points');
  assert.equal(hardFail.passBonus, 0);
  assert.deepEqual(hardFail.newBadgeIds, [], 'no badge until every level is passed');
  assert.deepEqual((await progressOf()).completedActivityIds, ['ai-phone-easy-v1', 'ai-phone-medium-v1']);
  assert.equal((await progressOf()).bestScores['ai-phone-hard-v1'], 2, 'the best score is still saved');
  const hardPass = await submit(learner, 'ai-phone-hard-v1', 3);
  assert.equal(hardPass.passed, true);
  assert.equal(hardPass.answerPoints, 10);
  assert.equal(hardPass.passBonus, 20);
  assert.equal(hardPass.pointsAwarded, 30);
  assert.equal(hardPass.levelCompleted, true);
  assert.deepEqual(hardPass.newBadgeIds, ['topic-phone']);
  const totals = await learnerRecords(db, learner.localId);
  assert.equal(totals.user.totalPoints, 70 + 60 + 30 + 20, 'easy 70 + medium 60 + hard 20 then 30');
});

test.after(() => app.delete());

async function call(learner, name, data) {
  const response = await fetch(`${baseUrl}/${name}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${learner.idToken}` }, body: JSON.stringify({ data }),
  });
  return response.json();
}

test('each attempt draws five questions from the bank, unseen first, and only the drawn questions can be answered', async () => {
  await resetGeneratedContent(db);
  await seedTopicsWithLegacyEasy(db, `bank${suffix}`);
  const clock = fakeClock();
  const run = (extend) => {
    clock.advance(HOUR + 1);
    return runGenerationForSet(db, { uid: 'admin-bank-draws', request: { topicId: 'phone', difficulty: 'easy', regenerate: false, extend }, provider: mockProvider().provider, source: 'mock-generated', now: clock.now });
  };
  await run(false);
  await run(true);
  await run(true);
  const id = 'ai-phone-easy-v1';
  const bank = (await db.collection('activities').doc(id).get()).data().questionIds;
  assert.equal(bank.length, 15);
  const learner = await createLearner();

  // Three attempts show all 15 questions once each, five at a time.
  const shown = [];
  for (let round = 0; round < 3; round += 1) {
    const draw = (await call(learner, 'startActivityAttempt', { activityId: id })).result;
    assert.equal(draw.questionIds.length, 5);
    assert.equal(draw.totalQuestions, 5);
    assert.equal(draw.bankSize, 15);
    assert.ok(draw.questionIds.every((questionId) => bank.includes(questionId)));
    shown.push(...draw.questionIds);
  }
  assert.equal(new Set(shown).size, 15, 'no question repeats until the whole bank has been seen');

  // A submission that was not started on the server is refused, even with valid bank questions.
  const unstarted = await call(learner, 'submitActivityAttempt', { activityId: id, attemptId: `bank-${suffix}-unstarted`,
    answers: bank.slice(0, 5).map((questionId) => ({ questionId, selectedOptionId: 'pause-check' })) });
  assert.equal(unstarted.error?.status, 'FAILED_PRECONDITION', JSON.stringify(unstarted));

  const draw = (await call(learner, 'startActivityAttempt', { activityId: id })).result;
  const notDrawn = bank.find((questionId) => !draw.questionIds.includes(questionId));
  const check = await call(learner, 'checkActivityAnswer', { activityId: id, questionId: notDrawn, selectedOptionId: 'pause-check' });
  assert.equal(check.error?.status, 'FAILED_PRECONDITION', 'answers to questions outside the draw are not checked');
  assert.equal((await call(learner, 'checkActivityAnswer', { activityId: id, questionId: draw.questionIds[0], selectedOptionId: 'pause-check' })).result.isCorrect, true);

  // Swapping in a question that was not drawn is refused.
  const swapped = await call(learner, 'submitActivityAttempt', { activityId: id, attemptId: draw.attemptId,
    answers: [notDrawn, ...draw.questionIds.slice(1)].map((questionId) => ({ questionId, selectedOptionId: 'pause-check' })) });
  assert.equal(swapped.error?.status, 'INVALID_ARGUMENT', JSON.stringify(swapped));

  const answers = draw.questionIds.map((questionId, index) => ({ questionId, selectedOptionId: index < 4 ? 'pause-check' : 'pay-now' }));
  const result = (await call(learner, 'submitActivityAttempt', { activityId: id, attemptId: draw.attemptId, answers })).result;
  assert.equal(result.score, 4);
  assert.equal(result.totalQuestions, 5, 'score is out of the five drawn questions, not the bank');
  assert.equal(result.passed, true);
  assert.equal(result.pointsAwarded, 4 * 10 + 20);
  const details = (await db.collection('attemptDetails').doc(draw.attemptId).get()).data();
  assert.deepEqual(details.drawnQuestionIds, draw.questionIds);
  assert.equal(details.bankSize, 15);

  // Retrying the same submission replays the saved result; the used draw cannot start another attempt.
  const replay = (await call(learner, 'submitActivityAttempt', { activityId: id, attemptId: draw.attemptId, answers })).result;
  assert.equal(replay.replayed, true);
  assert.equal(replay.pointsAwarded, 60);
  const reuse = await call(learner, 'submitActivityAttempt', { activityId: id, attemptId: `bank-${suffix}-reuse`, answers });
  assert.equal(reuse.error?.status, 'FAILED_PRECONDITION', JSON.stringify(reuse));
  const progress = (await db.collection('progress').doc(`${learner.localId}_phone`).get()).data();
  assert.equal(progress.bestScores[id], 4);
  assert.ok(progress.completedActivityIds.includes(id));

  // The draw record is server-only.
  const draws = await db.collection('questionDraws').where('userId', '==', learner.localId).get();
  assert.equal(draws.size, 1);
});
