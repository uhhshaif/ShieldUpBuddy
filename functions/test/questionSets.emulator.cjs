// End-to-end tests of automatic generation -> validation -> publication using
// MOCK Gemini responses (labelled mock-generated) on a throwaway emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { runGenerationForSet } = require('../lib/questionSetGeneration.js');
const { runBatch, GENERATION_ORDER } = require('../lib/questionGenerationBatch.js');
const { getRemainingGenerationRequests, getNextGenerationSlotAt } = require('../lib/questionGenerationLimit.js');
const {
  buildGenerationCoverage, claimGenerationJob, setQuestionSetStatus, correctQuestion, resetGenerationJob, GENERATION_LEASE_MS,
} = require('../lib/questionSetStore.js');
const { mockProvider } = require('./fixtures/mockGemini.cjs');
const { TOPICS, requireThrowawayEmulator, resetGeneratedContent, seedTopicsWithLegacyEasy, fakeClock, plain, assertNoAnswerKeys } = require('./fixtures/emulatorSeed.cjs');

requireThrowawayEmulator();
const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const app = initializeApp({ projectId }, `question-sets-emulator-${Date.now()}`);
const db = getFirestore(app);
const HOUR = 3_600_000;
let legacy;
let suffixCounter = 0;
const generate = (uid, topicId, difficulty, provider, clock, regenerate = false) => runGenerationForSet(db, {
  uid, request: { topicId, difficulty, regenerate }, provider, source: 'mock-generated', now: clock.now,
});
const errorOf = async (promise) => { try { await promise; } catch (error) { return error; } assert.fail('expected an error'); };
const activity = async (id) => (await db.collection('activities').doc(id).get()).data();
const required = async (topicId) => (await db.collection('topics').doc(topicId).get()).data().requiredActivityIds;
const job = async (id) => (await db.collection('questionSetJobs').doc(id).get()).data();

async function freshState() {
  await resetGeneratedContent(db);
  legacy = await seedTopicsWithLegacyEasy(db, `qs${++suffixCounter}`);
}

test('the batch generates, checks and publishes all 21 sets (105 questions) and archives the starter Easy sets', async () => {
  await freshState();
  const legacyBefore = Object.fromEntries(await Promise.all(TOPICS.map(async (topicId) => [topicId, plain(await activity(legacy[topicId].activityId))])));
  const clock = fakeClock();
  const startedAt = clock.value;
  const { provider, calls } = mockProvider();
  const uid = 'admin-batch';
  const summary = await runBatch({
    getStatus: async () => {
      const timestamps = (await db.collection('questionGenerationLimits').doc(uid).get()).data()?.timestamps;
      return { coverage: await buildGenerationCoverage(db, clock.now()), remainingRequests: getRemainingGenerationRequests(timestamps, clock.now()), nextSlotAt: getNextGenerationSlotAt(timestamps, clock.now()) };
    },
    generate: (target) => generate(uid, target.topicId, target.difficulty, provider, clock),
    sleep: async (ms) => clock.advance(ms),
    now: clock.now,
    log: () => {},
  }, { wait: true });

  assert.equal(summary.outcome, 'complete');
  assert.deepEqual(summary.published, GENERATION_ORDER.map(({ topicId, difficulty }) => `ai-${topicId}-${difficulty}-v1`));
  assert.equal(calls.filter((call) => call.kind === 'generate').length, 21);
  assert.equal(calls.filter((call) => call.kind === 'verify').length, 21, 'every set is checked once before publication');

  let questionTotal = 0;
  for (const topicId of TOPICS) {
    assert.deepEqual(await required(topicId), ['easy', 'medium', 'hard'].map((level) => `ai-${topicId}-${level}-v1`), `${topicId} requires the three published levels`);
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const id = `ai-${topicId}-${difficulty}-v1`;
      const data = await activity(id);
      assert.equal(data.status, 'published');
      assert.equal(data.source, 'mock-generated', 'mock content is never labelled as Gemini output');
      assert.equal(data.difficulty, difficulty);
      assert.equal(data.questionIds.length, 5);
      for (const questionId of data.questionIds) {
        const question = (await db.collection('questions').doc(questionId).get()).data();
        assertNoAnswerKeys(question);
        assert.equal(question.options.length, 4);
        const answer = (await db.collection('questionAnswers').doc(questionId).get()).data();
        assert.ok(question.options.some((option) => option.id === answer.correctOptionId));
        questionTotal += 1;
      }
      assert.equal((await job(id)).state, 'published');
    }
    // The starter set is archived, not deleted: every original field is kept.
    const archived = plain(await activity(legacy[topicId].activityId));
    assert.equal(archived.status, 'archived');
    assert.equal(archived.replacedBy, `ai-${topicId}-easy-v1`);
    const { status: _s, archivedAt: _a, archivedReason: _r, replacedBy: _b, ...kept } = archived;
    const { status: _s2, ...original } = legacyBefore[topicId];
    assert.deepEqual(kept, original);
    for (const id of legacy[topicId].questionIds) assert.ok((await db.collection('questions').doc(id).get()).exists, 'starter questions are kept for history');
  }
  assert.equal(questionTotal, 105);
  assert.ok(clock.value - startedAt >= 6 * HOUR, 'the existing three-per-hour limit paced the run (21 sets needed at least six waits)');

  // A second run makes no AI requests and changes nothing.
  const rerun = mockProvider();
  const second = await runBatch({
    getStatus: async () => ({ coverage: await buildGenerationCoverage(db, clock.now()), remainingRequests: 3, nextSlotAt: null }),
    generate: (target) => generate(uid, target.topicId, target.difficulty, rerun.provider, clock),
    sleep: async () => {}, now: clock.now, log: () => {},
  }, { wait: false });
  assert.equal(second.outcome, 'complete');
  assert.equal(rerun.calls.length, 0);
});

test('invalid sets are never published, failures are recorded and three in a row park the set', async () => {
  await freshState();
  const clock = fakeClock();
  const uid = 'admin-failures';
  const id = 'ai-phone-easy-v1';
  const legacyId = legacy.phone.activityId;

  const linkSet = mockProvider({ mutate: (set) => { set.questions[2].scenario += ' Visit www.fake-bank.example now.'; return set; } });
  const first = await errorOf(generate(uid, 'phone', 'easy', linkSet.provider, clock));
  assert.equal(first.code, 'data-loss');
  assert.equal(first.details.stage, 'content-checks');
  assert.ok(first.details.issues.some((issue) => /web link/.test(issue)));
  assert.equal(linkSet.calls.length, 1, 'the AI checker is not called for a set that already failed');
  assert.equal(await activity(id), undefined, 'nothing is published');
  assert.equal((await activity(legacyId)).status, 'published', 'the starter set stays available until a valid replacement exists');
  assert.deepEqual(await required('phone'), [legacyId]);
  assert.equal((await job(id)).state, 'failed');
  assert.equal((await job(id)).lastError.stage, 'content-checks');

  const rejected = await errorOf(generate(uid, 'phone', 'easy', mockProvider({ failCheck: (index, name) => index === 1 && name === 'markedAnswerIsCorrect' }).provider, clock));
  assert.equal(rejected.code, 'data-loss');
  assert.equal(rejected.details.stage, 'ai-check');
  assert.match(rejected.details.issues[0], /Question 2 failed markedAnswerIsCorrect/);
  assert.equal(await activity(id), undefined);

  clock.advance(HOUR + 1);
  const malformed = await errorOf(generate(uid, 'phone', 'easy', mockProvider({ rawGeneration: '{"topicId":"phone"' }).provider, clock));
  assert.equal(malformed.details.stage, 'structure');
  assert.equal((await job(id)).state, 'needs-attention');
  assert.equal((await job(id)).consecutiveFailures, 3);

  const quotaBefore = (await db.collection('questionGenerationLimits').doc(uid).get()).data().timestamps.length;
  const parked = mockProvider();
  const blocked = await errorOf(generate(uid, 'phone', 'easy', parked.provider, clock));
  assert.equal(blocked.code, 'already-exists');
  assert.equal(blocked.details.reason, 'needs-attention');
  assert.equal(parked.calls.length, 0);
  assert.equal((await db.collection('questionGenerationLimits').doc(uid).get()).data().timestamps.length, quotaBefore, 'a refused request uses no quota');

  await resetGenerationJob(db, id);
  const published = await generate(uid, 'phone', 'easy', mockProvider().provider, clock);
  assert.equal(published.activityId, id);
  assert.deepEqual(published.archivedActivityIds, [legacyId]);
  assert.deepEqual(await required('phone'), [id]);
});

test('provider errors are recorded without publishing; a busy provider is reported as a rate limit', async () => {
  await freshState();
  const clock = fakeClock();
  const busy = await errorOf(generate('admin-provider', 'family', 'medium', mockProvider({ generationError: Object.assign(new Error('quota'), { status: 429 }) }).provider, clock));
  assert.equal(busy.code, 'unavailable');
  assert.equal(busy.details.reason, 'rate-limit');
  const broken = await errorOf(generate('admin-provider', 'family', 'medium', mockProvider({ verificationError: new Error('network down') }).provider, clock));
  assert.equal(broken.code, 'unavailable');
  assert.equal(broken.details.stage, 'ai-check');
  assert.equal(await activity('ai-family-medium-v1'), undefined);
  assert.equal((await job('ai-family-medium-v1')).lastError.code, 'provider-error');
});

test('an overloaded provider (HTTP 503) returns the hourly slot and never parks the set', async () => {
  await freshState();
  const clock = fakeClock();
  const uid = 'admin-overloaded';
  const overloaded = () => mockProvider({ generationError: Object.assign(new Error('overloaded'), { status: 503 }) }).provider;
  const slots = async () => (await db.collection('questionGenerationLimits').doc(uid).get()).data()?.timestamps ?? [];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    clock.advance(1_000);
    const error = await errorOf(generate(uid, 'shopping', 'easy', overloaded(), clock));
    assert.equal(error.code, 'unavailable');
    assert.equal(error.details.reason, 'busy');
    assert.deepEqual(await slots(), [], `attempt ${attempt}: the busy attempt did not use up an hourly slot`);
    const stored = await job('ai-shopping-easy-v1');
    assert.equal(stored.state, 'failed', 'still retryable, not needs-attention');
    assert.equal(stored.consecutiveFailures, 0);
    assert.deepEqual(stored.lastError.issues, ['provider HTTP status 503']);
  }
  assert.equal(await activity('ai-shopping-easy-v1'), undefined, 'nothing was published');
  // Once the provider recovers the same set publishes normally and uses exactly one slot.
  const result = await generate(uid, 'shopping', 'easy', mockProvider().provider, clock);
  assert.equal(result.status, 'published');
  assert.equal((await slots()).length, 1);
});

test('the hourly limit stops a fourth request before any AI call and leaves that set untouched', async () => {
  await freshState();
  const clock = fakeClock();
  const uid = 'admin-limit';
  for (const topicId of ['phone', 'phishing', 'shopping']) await generate(uid, topicId, 'medium', mockProvider().provider, clock);
  const fourth = mockProvider();
  const limited = await errorOf(generate(uid, 'relationship', 'medium', fourth.provider, clock));
  assert.equal(limited.code, 'resource-exhausted');
  assert.equal(fourth.calls.length, 0);
  assert.equal(await job('ai-relationship-medium-v1'), undefined, 'the claim is released so the set stays missing');
  clock.advance(HOUR + 1);
  assert.equal((await generate(uid, 'relationship', 'medium', mockProvider().provider, clock)).status, 'published');
});

test('a set being generated cannot be generated twice; an interrupted one is resumed after its lease expires', async () => {
  await freshState();
  const clock = fakeClock();
  await claimGenerationJob(db, { topicId: 'investment', difficulty: 'hard', uid: 'crashed-run', regenerate: false, now: clock.now() });
  const concurrent = mockProvider();
  const inProgress = await errorOf(generate('admin-resume', 'investment', 'hard', concurrent.provider, clock));
  assert.equal(inProgress.code, 'aborted');
  assert.equal(concurrent.calls.length, 0);
  assert.equal((await buildGenerationCoverage(db, clock.now())).find((entry) => entry.activityId === 'ai-investment-hard-v1').state, 'generating');
  clock.advance(GENERATION_LEASE_MS + 1);
  assert.equal((await buildGenerationCoverage(db, clock.now())).find((entry) => entry.activityId === 'ai-investment-hard-v1').state, 'interrupted');
  assert.equal((await generate('admin-resume', 'investment', 'hard', mockProvider().provider, clock)).status, 'published');
  const again = await errorOf(generate('admin-resume', 'investment', 'hard', mockProvider().provider, clock));
  assert.equal(again.code, 'already-exists', 'a published set is skipped, never duplicated');
});

test('regenerating keeps the activity ID, bumps the version and keeps earlier questions for history', async () => {
  await freshState();
  const clock = fakeClock();
  const first = await generate('admin-regen', 'shopping', 'medium', mockProvider().provider, clock);
  const before = await activity(first.activityId);
  const second = await generate('admin-regen', 'shopping', 'medium', mockProvider().provider, clock, true);
  const after = await activity(first.activityId);
  assert.equal(second.activityId, first.activityId);
  assert.equal(after.version, 2);
  assert.deepEqual(after.previousQuestionIds, before.questionIds);
  assert.ok(after.questionIds.every((id) => id.includes('-r2-')));
  for (const id of before.questionIds) assert.ok((await db.collection('questions').doc(id).get()).exists);
  assert.deepEqual(await required('shopping'), [legacy.shopping.activityId, first.activityId]);
});

test('a leftover unpublished draft from the retired review workflow is replaced, not deleted', async () => {
  await freshState();
  const clock = fakeClock();
  const id = 'ai-phone-medium-v1';
  const oldQuestionIds = [1, 2, 3].map((n) => `${id}-q${n}`);
  await db.collection('activities').doc(id).set({
    topicId: 'phone', type: 'scenario-quiz', difficulty: 'medium', title: 'Medium practice questions', status: 'draft',
    source: 'gemini-draft', questionIds: oldQuestionIds, questionCount: 3, version: 1, generatedBy: 'someone',
  });
  for (const questionId of oldQuestionIds) await db.collection('questions').doc(questionId).set({ activityId: id, prompt: 'old draft' });
  assert.equal((await buildGenerationCoverage(db, clock.now())).find((entry) => entry.activityId === id).state, 'missing');
  assert.deepEqual(await required('phone'), [legacy.phone.activityId], 'an unpublished draft is never required');

  const result = await generate('admin-draft', 'phone', 'medium', mockProvider().provider, clock);
  const after = await activity(id);
  assert.equal(result.status, 'published');
  assert.equal(after.status, 'published');
  assert.equal(after.source, 'mock-generated');
  assert.equal(after.version, 2);
  assert.equal(after.questionIds.length, 5);
  assert.ok(after.questionIds.every((questionId) => questionId.includes('-r2-')), 'new question IDs never collide with the draft');
  assert.deepEqual(after.previousQuestionIds, oldQuestionIds);
  for (const questionId of oldQuestionIds) assert.ok((await db.collection('questions').doc(questionId).get()).exists);
  assert.deepEqual(await required('phone'), [legacy.phone.activityId, id]);
});

test('admin tools disable, restore, archive and correct sets; invalid corrections are refused', async () => {
  await freshState();
  const clock = fakeClock();
  const easy = (await generate('admin-tools', 'passwords', 'easy', mockProvider().provider, clock)).activityId;
  const medium = (await generate('admin-tools', 'passwords', 'medium', mockProvider().provider, clock)).activityId;
  assert.deepEqual(await required('passwords'), [easy, medium]);

  await assert.rejects(setQuestionSetStatus(db, medium, 'disabled', ''), /reason/);
  await setQuestionSetStatus(db, medium, 'disabled', 'Fixture: wording needs checking');
  assert.equal((await activity(medium)).status, 'disabled');
  assert.deepEqual(await required('passwords'), [easy], 'a disabled set is hidden and no longer required');
  const batchView = await buildGenerationCoverage(db, clock.now());
  assert.equal(batchView.find((entry) => entry.activityId === medium).state, 'disabled');

  await setQuestionSetStatus(db, medium, 'published', 'Fixture: checked');
  assert.deepEqual(await required('passwords'), [easy, medium]);
  await setQuestionSetStatus(db, medium, 'archived', 'Fixture: retired');
  assert.deepEqual(await required('passwords'), [easy]);
  await assert.rejects(setQuestionSetStatus(db, legacy.passwords.activityId, 'published', 'Fixture'), /not a generated set/);

  const questionId = (await activity(easy)).questionIds[0];
  await correctQuestion(db, questionId, { explanation: 'Corrected explanation: a long, unique password keeps the account safer.' }, 'Fixture: clearer wording');
  assert.match((await db.collection('questions').doc(questionId).get()).data().explanation, /^Corrected explanation/);
  assert.equal((await activity(easy)).correctionCount, 1);

  const unchanged = (await db.collection('questions').doc(questionId).get()).data();
  await assert.rejects(correctQuestion(db, questionId, { explanation: 'See https://example.com for the full explanation of this.' }, 'Fixture'), /fail validation/);
  await assert.rejects(correctQuestion(db, questionId, { correctOptionId: 'no-such-option' }, 'Fixture'), /fail validation/);
  await assert.rejects(correctQuestion(db, questionId, { topicId: 'phone' }, 'Fixture'), /can be corrected/);
  assert.deepEqual((await db.collection('questions').doc(questionId).get()).data(), unchanged, 'refused corrections write nothing');
  assert.equal((await db.collection('questionAnswers').doc(questionId).get()).data().correctOptionId, 'pause-check');

  const log = (await db.collection('questionSetAdminLog').get()).docs.map((doc) => doc.data().action).sort();
  assert.deepEqual(log, ['correct-question', 'status:archived', 'status:disabled', 'status:published']);
});

test.after(() => app.delete());

const extend = (uid, topicId, difficulty, provider, clock) => runGenerationForSet(db, {
  uid, request: { topicId, difficulty, regenerate: false, extend: true }, provider, source: 'mock-generated', now: clock.now,
});

test('growing a bank adds five new, different questions under the same activity and keeps every existing question', async () => {
  await freshState();
  const clock = fakeClock();
  const uid = 'admin-bank';
  const id = 'ai-phone-easy-v1';
  await generate(uid, 'phone', 'easy', mockProvider().provider, clock);
  await generate(uid, 'phone', 'medium', mockProvider().provider, clock);
  const before = await activity(id);
  const mediumQuestion = (await db.collection('questions').doc((await activity('ai-phone-medium-v1')).questionIds[0]).get()).data();

  const growth = mockProvider();
  clock.advance(HOUR + 1);
  const result = await extend(uid, 'phone', 'easy', growth.provider, clock);
  assert.equal(result.activityId, id, 'same activity ID, so saved scores stay linked');
  assert.equal(result.questionCount, 10);
  assert.equal(result.addedQuestionCount, 5);
  const after = await activity(id);
  assert.equal(after.status, 'published');
  assert.equal(after.version, before.version + 1);
  assert.equal(after.questionsPerAttempt, 5);
  assert.deepEqual(after.questionIds.slice(0, 5), before.questionIds, 'existing questions are kept, in order');
  assert.deepEqual(after.questionIds.slice(5), [6, 7, 8, 9, 10].map((n) => `${id}-r${after.version}-q${n}`));
  for (const questionId of after.questionIds.slice(5)) {
    const question = (await db.collection('questions').doc(questionId).get()).data();
    assertNoAnswerKeys(question);
    assert.equal(question.source, 'mock-generated');
    assert.ok((await db.collection('questionAnswers').doc(questionId).get()).exists);
  }
  assert.equal((await job(id)).state, 'published');
  assert.deepEqual(await required('phone'), [id, 'ai-phone-medium-v1'], 'topic requirements are unchanged');
  // The prompt tells Gemini which situations are taken, including other levels of the topic.
  const prompt = growth.calls.find((call) => call.kind === 'generate').prompt;
  assert.match(prompt, /already used in this topic/);
  assert.ok(prompt.includes('(medium) ' + mediumQuestion.scenario.slice(0, 40)), 'medium situations are listed when growing the easy bank');
});

test('a near-duplicate of a question at another level is rejected and the bank is left unchanged', async () => {
  await freshState();
  const clock = fakeClock();
  const uid = 'admin-bank-dup';
  await generate(uid, 'phone', 'easy', mockProvider().provider, clock);
  await generate(uid, 'phone', 'hard', mockProvider().provider, clock);
  const hardScenario = (await db.collection('questions').doc((await activity('ai-phone-hard-v1')).questionIds[2]).get()).data().scenario;
  const before = await activity('ai-phone-easy-v1');
  clock.advance(HOUR + 1);
  const copying = mockProvider({ mutate: (set) => { set.questions[0].scenario = hardScenario.replace('Aminah', 'Siti'); return set; } });
  const error = await errorOf(extend(uid, 'phone', 'easy', copying.provider, clock));
  assert.equal(error.code, 'data-loss');
  assert.ok(error.details.issues.some((issue) => /too similar to an existing hard question/.test(issue)), JSON.stringify(error.details.issues));
  assert.equal(copying.calls.filter((call) => call.kind === 'verify').length, 0, 'rejected before the AI check');
  assert.deepEqual(plain(await activity('ai-phone-easy-v1')), plain(before), 'nothing appended');
  assert.equal((await job('ai-phone-easy-v1')).state, 'failed');
  // A later clean attempt still grows the bank.
  const ok = await extend(uid, 'phone', 'easy', mockProvider().provider, clock);
  assert.equal(ok.questionCount, 10);
});

test('only published levels can grow, and a bank never exceeds its limit', async () => {
  await freshState();
  const clock = fakeClock();
  const uid = 'admin-bank-limit';
  const missing = await errorOf(extend(uid, 'phone', 'hard', mockProvider().provider, clock));
  assert.equal(missing.code, 'failed-precondition');
  assert.equal(missing.details.reason, 'not-published');
  await generate(uid, 'phone', 'hard', mockProvider().provider, clock);
  for (let size = 10; size <= 30; size += 5) {
    clock.advance(HOUR + 1);
    assert.equal((await extend(uid, 'phone', 'hard', mockProvider().provider, clock)).questionCount, size);
  }
  clock.advance(HOUR + 1);
  const full = await errorOf(extend(uid, 'phone', 'hard', mockProvider().provider, clock));
  assert.equal(full.code, 'failed-precondition');
  assert.equal(full.details.reason, 'bank-full');
  assert.equal((await activity('ai-phone-hard-v1')).questionIds.length, 30);
  const coverage = (await buildGenerationCoverage(db, clock.now())).find((entry) => entry.activityId === 'ai-phone-hard-v1');
  assert.equal(coverage.questionCount, 30);
  assert.equal(coverage.questionsPerAttempt, 5);
});
