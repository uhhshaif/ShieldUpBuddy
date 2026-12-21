// Shared setup for emulator tests of generated question sets. These tests write
// fixture data, so they refuse to run unless started by `firebase emulators:exec`
// (a throwaway emulator with no imported learner data).
const assert = require('node:assert/strict');

const TOPICS = ['phone', 'phishing', 'shopping', 'relationship', 'investment', 'family', 'passwords'];

function requireThrowawayEmulator() {
  if (!process.env.FIREBASE_EMULATOR_HUB || !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Run these tests with `npm run test:emulator` (a throwaway emulator), never against the saved learner emulator.');
  }
}

/** Removes generated-set fixtures from earlier test files in the same throwaway emulator. */
async function resetGeneratedContent(db) {
  requireThrowawayEmulator();
  const deletions = [];
  for (const name of ['questionSetJobs', 'questionGenerationLimits', 'questionSetAdminLog']) {
    for (const doc of (await db.collection(name).get()).docs) deletions.push(doc.ref);
  }
  // Throwaway emulator only: clear every fixture activity so earlier test files cannot leak into topic requirements.
  for (const doc of (await db.collection('activities').get()).docs) deletions.push(doc.ref);
  for (const name of ['questions', 'questionAnswers']) {
    for (const doc of (await db.collection(name).get()).docs) if (doc.id.startsWith('ai-')) deletions.push(doc.ref);
  }
  for (const ref of deletions) await ref.delete();
}

/** Seeds the seven topics, each with a published hand-written starter Easy set (three questions). */
async function seedTopicsWithLegacyEasy(db, suffix) {
  requireThrowawayEmulator();
  const legacy = {};
  for (const topicId of TOPICS) {
    const activityId = `legacy-${topicId}-${suffix}`;
    const questionIds = [1, 2, 3].map((n) => `${activityId}-q${n}`);
    await db.collection('topics').doc(topicId).set({
      active: true, title: `Fixture ${topicId}`, learningObjectives: [`Fixture objective for ${topicId}`],
      educationalContent: [{ heading: 'Fixture heading', text: 'Fixture guide text.' }], keyTakeaways: ['Fixture takeaway'],
      requiredActivityIds: [activityId],
    });
    await db.collection('activities').doc(activityId).set({
      topicId, type: 'scenario-quiz', difficulty: 'beginner', status: 'published', source: 'local-demo-published',
      title: 'Practise what you learned', questionIds, questionCount: 3, version: 1,
    });
    for (const id of questionIds) {
      await db.collection('questions').doc(id).set({
        activityId, prompt: 'Fixture starter question?', scenario: 'Fixture starter scenario.', explanation: 'Fixture explanation.',
        options: [{ id: 'safe', text: 'Fixture safe option' }, { id: 'unsafe', text: 'Fixture unsafe option' }],
      });
      await db.collection('questionAnswers').doc(id).set({ correctOptionId: 'safe' });
    }
    legacy[topicId] = { activityId, questionIds };
  }
  await db.collection('badges').doc('topic-phone').set({ title: 'Phone topic fixture badge' });
  await db.collection('badges').doc('all-topics').set({ title: 'All topics fixture badge' });
  return legacy;
}

/** A controllable clock so hourly-limit behaviour can be tested without waiting. */
function fakeClock(start = Date.now()) {
  const clock = { value: start, now: () => clock.value, advance: (ms) => { clock.value += ms; } };
  return clock;
}

const plain = (value) => JSON.parse(JSON.stringify(value, (_key, item) => (item && typeof item.toMillis === 'function' ? `ts:${item.toMillis()}` : item)));

async function learnerRecords(db, uid) {
  const byUser = async (name) => (await db.collection(name).where('userId', '==', uid).get()).docs
    .map((doc) => [doc.id, plain(doc.data())]).sort(([a], [b]) => a.localeCompare(b));
  return {
    user: plain((await db.collection('users').doc(uid).get()).data()),
    progress: await byUser('progress'), attempts: await byUser('attempts'),
    attemptDetails: await byUser('attemptDetails'), userBadges: await byUser('userBadges'),
  };
}

function assertNoAnswerKeys(questionData) {
  assert.equal(Object.hasOwn(questionData, 'correctOptionId'), false, 'learner question documents must not contain answer keys');
}

module.exports = { TOPICS, requireThrowawayEmulator, resetGeneratedContent, seedTopicsWithLegacyEasy, fakeClock, plain, learnerRecords, assertNoAnswerKeys };
