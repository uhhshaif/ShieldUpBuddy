const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { migrateLegacyAttempt } = require('../lib/legacyAttemptMigration.js');
const { assertAttemptReplayMatches } = require('../lib/attemptReplay.js');

const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const app = initializeApp({ projectId }, `legacy-migration-test-${randomUUID()}`);
const db = getFirestore(app);
const ids = [];

function legacyRecord(overrides = {}) {
  return {
    userId: `fictional-user-${randomUUID()}`,
    activityId: 'fictional-activity',
    score: 1,
    totalQuestions: 1,
    pointsAwarded: 30,
    completedAt: new Date(),
    answerResults: [{ questionId: 'fictional-question', selectedOptionId: 'safe-option', isCorrect: true }],
    ...overrides,
  };
}

async function createRecord(data) {
  const id = `legacy-${randomUUID()}`;
  ids.push(id);
  await db.collection('attempts').doc(id).set(data);
  return id;
}

test('dry run reports a valid candidate without writing either document', async () => {
  const id = await createRecord(legacyRecord());
  assert.equal(await migrateLegacyAttempt(db, id, false), 'migrated');
  assert.equal((await db.collection('attempts').doc(id).get()).data().answerResults.length, 1);
  assert.equal((await db.collection('attemptDetails').doc(id).get()).exists, false);
});

test('apply preserves private details and public summary, then repeat is clean', async () => {
  const source = legacyRecord();
  const id = await createRecord(source);
  assert.equal(await migrateLegacyAttempt(db, id, true), 'migrated');

  const summary = (await db.collection('attempts').doc(id).get()).data();
  const details = (await db.collection('attemptDetails').doc(id).get()).data();
  assert.equal(Object.hasOwn(summary, 'answerResults'), false);
  assert.equal(summary.score, source.score);
  assert.equal(summary.pointsAwarded, source.pointsAwarded);
  assert.equal(details.userId, source.userId);
  assert.equal(details.activityId, source.activityId);
  assert.deepEqual(details.answerResults, source.answerResults);
  assert.equal(await migrateLegacyAttempt(db, id, true), 'clean');

  assert.doesNotThrow(() => assertAttemptReplayMatches(details, source.userId, source.activityId, [
    { questionId: 'fictional-question', selectedOptionId: 'safe-option' },
  ]));
  assert.doesNotThrow(() => assertAttemptReplayMatches(source, source.userId, source.activityId, [
    { questionId: 'fictional-question', selectedOptionId: 'safe-option' },
  ]));
});

test('malformed legacy records are reported and left unchanged', async () => {
  const id = await createRecord(legacyRecord({ answerResults: [{ questionId: 'q', selectedOptionId: 'a' }] }));
  await assert.rejects(migrateLegacyAttempt(db, id, true), /missing.*isCorrect/i);
  assert.equal((await db.collection('attempts').doc(id).get()).data().answerResults.length, 1);
  assert.equal((await db.collection('attemptDetails').doc(id).get()).exists, false);
});

test('conflicting preexisting private details are not overwritten or discarded', async () => {
  const source = legacyRecord();
  const id = await createRecord(source);
  await db.collection('attemptDetails').doc(id).set({
    userId: source.userId, activityId: source.activityId,
    answerResults: [{ questionId: 'different-question', selectedOptionId: 'safe-option', isCorrect: true }],
  });
  await assert.rejects(migrateLegacyAttempt(db, id, true), /conflict/i);
  assert.equal((await db.collection('attempts').doc(id).get()).data().answerResults.length, 1);
});

test.after(async () => {
  for (const id of ids) {
    await Promise.all([
      db.collection('attempts').doc(id).delete(),
      db.collection('attemptDetails').doc(id).delete(),
    ]);
  }
  await app.delete();
});
