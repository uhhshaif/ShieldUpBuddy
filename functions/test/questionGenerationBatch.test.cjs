const test = require('node:test');
const assert = require('node:assert/strict');
const { GENERATION_ORDER, selectNextSet, selectNextExtension, runBatch } = require('../lib/questionGenerationBatch.js');

const TOPICS = ['phone', 'phishing', 'shopping', 'relationship', 'investment', 'family', 'passwords'];
const LEVELS = ['easy', 'medium', 'hard'];
const allSets = () => LEVELS.flatMap((difficulty) => TOPICS.map((topicId) => ({ topicId, difficulty, activityId: `ai-${topicId}-${difficulty}-v1`, state: 'missing' })));

/** A fake backend: tracks published sets and an hourly allowance on a fake clock. */
function fakeBackend({ limit = 3, failures = {}, busyOnce = new Set(), busyReason = 'rate-limit', now = { value: 0 } } = {}) {
  const coverage = allSets();
  const used = [];
  const calls = [];
  const remaining = () => limit - used.filter((stamp) => stamp > now.value - 3_600_000).length;
  return {
    coverage, calls, now,
    deps: {
      getStatus: async () => ({
        coverage: coverage.map((entry) => ({ ...entry })),
        remainingRequests: Math.max(0, remaining()),
        nextSlotAt: remaining() > 0 ? null : Math.min(...used.filter((stamp) => stamp > now.value - 3_600_000)) + 3_600_000,
      }),
      generate: async (target) => {
        calls.push(target.activityId);
        if (remaining() < 1) throw Object.assign(new Error('limit'), { code: 'resource-exhausted' });
        if (busyOnce.delete(target.activityId)) throw Object.assign(new Error('busy'), { code: 'unavailable', details: { reason: busyReason } });
        used.push(now.value);
        const entry = coverage.find((item) => item.activityId === target.activityId);
        if (failures[target.activityId]) {
          entry.state = 'failed';
          throw Object.assign(new Error('rejected'), { code: 'data-loss', details: { stage: 'ai-check', issues: ['mock objection'] } });
        }
        entry.state = 'published';
        return { activityId: target.activityId, version: 1 };
      },
      sleep: async (ms) => { now.value += ms; },
      now: () => now.value,
      log: () => {},
    },
  };
}

test('generation order is every Easy set, then Medium, then Hard, in topic order', () => {
  assert.equal(GENERATION_ORDER.length, 21);
  assert.deepEqual(GENERATION_ORDER.slice(0, 7).map((item) => item.difficulty), Array(7).fill('easy'));
  assert.deepEqual(GENERATION_ORDER.slice(7, 14).map((item) => item.topicId), TOPICS);
  assert.deepEqual(GENERATION_ORDER[20], { topicId: 'passwords', difficulty: 'hard' });
});

test('selection skips published, disabled, archived, in-progress and parked sets', () => {
  const coverage = allSets();
  const states = { 'ai-phone-easy-v1': 'published', 'ai-phishing-easy-v1': 'disabled', 'ai-shopping-easy-v1': 'archived',
    'ai-relationship-easy-v1': 'generating', 'ai-investment-easy-v1': 'needs-attention' };
  for (const entry of coverage) entry.state = states[entry.activityId] ?? entry.state;
  assert.equal(selectNextSet(coverage).activityId, 'ai-family-easy-v1');
  coverage.find((entry) => entry.activityId === 'ai-family-easy-v1').state = 'interrupted';
  assert.equal(selectNextSet(coverage).activityId, 'ai-family-easy-v1', 'an interrupted set is resumed');
  for (const entry of coverage) entry.state = 'published';
  assert.equal(selectNextSet(coverage), null);
});

test('without --wait the run stops at the hourly limit and reports when to resume', async () => {
  const backend = fakeBackend();
  const summary = await runBatch(backend.deps, { wait: false });
  assert.equal(summary.outcome, 'rate-limited');
  assert.deepEqual(summary.published, ['ai-phone-easy-v1', 'ai-phishing-easy-v1', 'ai-shopping-easy-v1']);
  assert.equal(summary.resumeAt, 3_600_000);
  assert.equal(summary.remainingSets, 18);
});

test('an interrupted run resumes with the next unpublished set and never repeats published ones', async () => {
  const now = { value: 0 };
  const backend = fakeBackend({ now });
  await runBatch(backend.deps, { wait: false, maxSets: 2 });
  now.value += 3_600_001;
  const second = await runBatch(backend.deps, { wait: false, maxSets: 2 });
  assert.deepEqual(second.published, ['ai-shopping-easy-v1', 'ai-relationship-easy-v1']);
  assert.equal(new Set(backend.calls).size, backend.calls.length, 'no set was requested twice');
});

test('with --wait the run pauses at the limit and completes all 21 sets (105 questions)', async () => {
  const backend = fakeBackend();
  const summary = await runBatch(backend.deps, { wait: true });
  assert.equal(summary.outcome, 'complete');
  assert.equal(summary.published.length, 21);
  assert.equal(summary.published.length * 5, 105);
  assert.ok(backend.now.value >= 6 * 3_600_000, 'at three sets per hour the run needs at least six waits');
  assert.equal(backend.calls.length, 21, 'the limit is checked before calling, so no request is wasted');
});

test('a failing set is retried in place (keeping difficulty order) up to three times, then the batch moves on', async () => {
  const backend = fakeBackend({ limit: 100, failures: { 'ai-phishing-easy-v1': true } });
  const summary = await runBatch(backend.deps, { wait: false });
  assert.equal(summary.outcome, 'nothing-retryable');
  assert.equal(summary.published.length, 20);
  const objection = { activityId: 'ai-phishing-easy-v1', code: 'data-loss', stage: 'ai-check', issues: ['mock objection'] };
  assert.deepEqual(summary.failed, [objection, objection, objection]);
  assert.equal(backend.calls.filter((id) => id === 'ai-phishing-easy-v1').length, 3);
  // The retries happen before the batch moves on to the next Easy set.
  assert.deepEqual(backend.calls.slice(0, 5), ['ai-phone-easy-v1', 'ai-phishing-easy-v1', 'ai-phishing-easy-v1', 'ai-phishing-easy-v1', 'ai-shopping-easy-v1']);
});

test('sets are attempted strictly by difficulty: every Easy, then every Medium, then every Hard', async () => {
  const backend = fakeBackend({ limit: 100 });
  await runBatch(backend.deps, { wait: false });
  const levels = backend.calls.map((id) => id.split('-').at(-2));
  assert.deepEqual(levels, [...Array(7).fill('easy'), ...Array(7).fill('medium'), ...Array(7).fill('hard')]);
});

test('an overloaded provider (reason busy) is treated like a rate limit: back off and retry the same set', async () => {
  const backend = fakeBackend({ limit: 100, busyOnce: new Set(['ai-phone-easy-v1']), busyReason: 'busy' });
  const waited = await runBatch(backend.deps, { wait: true, providerBackoffMs: 60_000, maxSets: 2 });
  assert.deepEqual(waited.published, ['ai-phone-easy-v1', 'ai-phishing-easy-v1']);
  assert.deepEqual(waited.failed, []);
});

test('a busy provider makes the run back off and retry the same set (or stop without --wait)', async () => {
  const stopped = await runBatch(fakeBackend({ limit: 100, busyOnce: new Set(['ai-phone-easy-v1']) }).deps, { wait: false });
  assert.equal(stopped.outcome, 'provider-busy');
  assert.deepEqual(stopped.published, []);
  const backend = fakeBackend({ limit: 100, busyOnce: new Set(['ai-phone-easy-v1']) });
  const waited = await runBatch(backend.deps, { wait: true, providerBackoffMs: 60_000, maxSets: 1 });
  assert.deepEqual(waited.published, ['ai-phone-easy-v1']);
  assert.ok(backend.now.value >= 60_000);
});

test('already-existing or in-progress sets are skipped without failing the run', async () => {
  const backend = fakeBackend({ limit: 100 });
  const original = backend.deps.generate;
  backend.deps.generate = async (target) => {
    if (target.activityId === 'ai-phone-easy-v1') throw Object.assign(new Error('in progress'), { code: 'aborted' });
    return original(target);
  };
  const summary = await runBatch(backend.deps, { wait: false, maxSets: 2 });
  assert.deepEqual(summary.skipped, ['ai-phone-easy-v1']);
  assert.deepEqual(summary.published, ['ai-phishing-easy-v1', 'ai-shopping-easy-v1']);
});

test('an unattended run gives up after too many pauses', async () => {
  const backend = fakeBackend({ limit: 0 });
  const summary = await runBatch(backend.deps, { wait: true, maxPauses: 2 });
  assert.equal(summary.outcome, 'too-many-pauses');
});

test('sets are paced little by little, and each busy reply backs off longer and slows the pace further', async () => {
  const backend = fakeBackend({ limit: 100, busyOnce: new Set(['ai-phishing-easy-v1']), busyReason: 'busy' });
  const startedAt = [];
  const generate = backend.deps.generate;
  backend.deps.generate = (target) => { startedAt.push([target.activityId, backend.now.value]); return generate(target); };
  const summary = await runBatch(backend.deps, { wait: true, gapMs: 120_000, maxGapMs: 600_000, providerBackoffMs: 300_000, maxSets: 3 });
  assert.deepEqual(summary.published, ['ai-phone-easy-v1', 'ai-phishing-easy-v1', 'ai-shopping-easy-v1']);
  const [phone, busy, phishing, shopping] = startedAt.map(([, at]) => at);
  assert.equal(busy - phone, 120_000, 'two-minute gap between sets');
  assert.ok(phishing - busy >= 300_000, 'backs off after the busy reply');
  assert.equal(shopping - phishing, 240_000, 'pace slows (gap doubled) after the busy reply');

  const twice = fakeBackend({ limit: 100, busyReason: 'busy' });
  let busyLeft = 2;
  const realGenerate = twice.deps.generate;
  const stamps = [];
  twice.deps.generate = (target) => {
    stamps.push(twice.now.value);
    if (busyLeft-- > 0) return Promise.reject(Object.assign(new Error('busy'), { code: 'unavailable', details: { reason: 'busy' } }));
    return realGenerate(target);
  };
  await runBatch(twice.deps, { wait: true, providerBackoffMs: 300_000, maxSets: 1 });
  assert.ok(stamps[1] - stamps[0] >= 300_000 && stamps[1] - stamps[0] < 600_000, 'first back-off is the base wait');
  assert.ok(stamps[2] - stamps[1] >= 600_000, 'second back-off is twice as long');
});

test('with a bank size, every level grows five at a time, smallest bank first, keeping difficulty order', async () => {
  const coverage = allSets().map((entry) => ({ ...entry, state: 'published', questionCount: 5, jobState: 'published' }));
  coverage.find((entry) => entry.activityId === 'ai-family-hard-v1').jobState = 'needs-attention'; // parked: never grown
  const order = [];
  const deps = {
    getStatus: async () => ({ coverage: coverage.map((entry) => ({ ...entry })), remainingRequests: 100, nextSlotAt: null }),
    generate: async (target) => {
      assert.equal(target.state, 'published', 'only extensions are requested once every level is published');
      const entry = coverage.find((item) => item.activityId === target.activityId);
      entry.questionCount += 5;
      order.push(`${entry.activityId}:${entry.questionCount}`);
      return { activityId: entry.activityId, version: entry.questionCount / 5, questionCount: entry.questionCount };
    },
    sleep: async () => {}, now: () => 0, log: () => {},
  };
  const summary = await runBatch(deps, { wait: true, bankSize: 15 });
  assert.equal(summary.outcome, 'complete');
  assert.equal(order.length, 20 * 2, '20 growable levels, two extensions each');
  assert.deepEqual(order.slice(0, 3), ['ai-phone-easy-v1:10', 'ai-phishing-easy-v1:10', 'ai-shopping-easy-v1:10']);
  assert.ok(order.slice(0, 20).every((item) => item.endsWith(':10')), 'every level reaches 10 before any reaches 15');
  assert.ok(!order.some((item) => item.startsWith('ai-family-hard-v1')), 'a parked level is left for an administrator');
  assert.equal(selectNextExtension(coverage, 15), null);
});

test('unpublished levels are still generated first; extensions only follow when nothing is missing', () => {
  const coverage = allSets().map((entry) => ({ ...entry, state: 'published', questionCount: 5 }));
  coverage[20].state = 'missing';
  assert.equal(selectNextSet(coverage).activityId, coverage[20].activityId);
  assert.equal(selectNextExtension(coverage, 15).activityId, 'ai-phone-easy-v1');
  assert.equal(selectNextExtension(coverage, 5), null, 'banks already at the target are left alone');
});
