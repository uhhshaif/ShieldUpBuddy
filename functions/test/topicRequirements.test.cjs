const test = require('node:test');
const assert = require('node:assert/strict');
const { computeRequiredActivityIds, canonicalActivityIds, generatedActivityId } = require('../lib/topicRequirements.js');

const legacyEasy = { topicId: 'phone', status: 'published', difficulty: 'beginner' };
const set = (difficulty, status = 'published') => ({ topicId: 'phone', status, difficulty });
const candidates = ['phone-call-quiz', ...canonicalActivityIds('phone')];

test('generated activity IDs are stable per topic and difficulty', () => {
  assert.equal(generatedActivityId('phone', 'easy'), 'ai-phone-easy-v1');
  assert.deepEqual(canonicalActivityIds('family'), ['ai-family-easy-v1', 'ai-family-medium-v1', 'ai-family-hard-v1']);
});

test('only published sets are required, ordered Easy, Medium, Hard', () => {
  const activities = new Map([
    ['ai-phone-hard-v1', set('hard')], ['ai-phone-medium-v1', set('medium')], ['ai-phone-easy-v1', set('easy')],
  ]);
  assert.deepEqual(computeRequiredActivityIds('phone', ['ai-phone-hard-v1', 'ai-phone-medium-v1', 'ai-phone-easy-v1'], activities),
    ['ai-phone-easy-v1', 'ai-phone-medium-v1', 'ai-phone-hard-v1']);
});

test('an archived starter set is no longer required once the generated Easy set is published', () => {
  const activities = new Map([['phone-call-quiz', { ...legacyEasy, status: 'archived' }], ['ai-phone-easy-v1', set('easy')]]);
  assert.deepEqual(computeRequiredActivityIds('phone', candidates, activities), ['ai-phone-easy-v1']);
});

test('missing, failed, disabled or archived generated sets never block completion', () => {
  for (const hard of [undefined, set('hard', 'disabled'), set('hard', 'archived'), set('hard', 'draft')]) {
    const activities = new Map([['ai-phone-easy-v1', set('easy')], ['ai-phone-medium-v1', set('medium')], ['ai-phone-hard-v1', hard]]);
    assert.deepEqual(computeRequiredActivityIds('phone', candidates, activities), ['ai-phone-easy-v1', 'ai-phone-medium-v1']);
  }
});

test('activities from another topic and malformed candidate IDs are ignored', () => {
  const activities = new Map([['phone-call-quiz', legacyEasy], ['ai-phone-medium-v1', { ...set('medium'), topicId: 'phishing' }]]);
  assert.deepEqual(computeRequiredActivityIds('phone', [...candidates, 42, null], activities), ['phone-call-quiz']);
});
