const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateActivityReward } = require('../lib/rewardPolicy.js');

test('first scenario completion awards answer points and the completion bonus', () => {
  assert.deepEqual(calculateActivityReward(2, 3, 'scenario-quiz', false), {
    score: 2,
    totalQuestions: 3,
    pointsAwarded: 40,
    completionBonus: 20,
    firstCompletion: true,
  });
});

test('an all-incorrect first scenario completion awards only the completion bonus', () => {
  assert.deepEqual(calculateActivityReward(0, 3, 'scenario-quiz', false), {
    score: 0,
    totalQuestions: 3,
    pointsAwarded: 20,
    completionBonus: 20,
    firstCompletion: true,
  });
});

test('completed activities can be retried, but score improvements earn no points', () => {
  assert.equal(calculateActivityReward(2, 3, 'scenario-quiz', true, 1).pointsAwarded, 0);
  assert.equal(calculateActivityReward(3, 3, 'scenario-quiz', true, 2).pointsAwarded, 0);
});

test('unchanged or lower scores award no answer points and do not deduct', () => {
  assert.equal(calculateActivityReward(2, 3, 'scenario-quiz', true, 2).pointsAwarded, 0);
  assert.equal(calculateActivityReward(1, 3, 'scenario-quiz', true, 2).pointsAwarded, 0);
});

test('completion bonus is only awarded on the first completion, including zero marks', () => {
  assert.equal(calculateActivityReward(0, 3, 'scenario-quiz', false, 0).pointsAwarded, 20);
  assert.equal(calculateActivityReward(0, 3, 'scenario-quiz', true, 0).pointsAwarded, 0);
});

test('validates previous best scores and score boundaries', () => {
  assert.equal(calculateActivityReward(0, 3, 'quiz', false, 0).pointsAwarded, 0);
  assert.equal(calculateActivityReward(3, 3, 'quiz', false, 0).pointsAwarded, 30);
  for (const invalid of [-1, 1.5, 4, NaN]) {
    assert.throws(() => calculateActivityReward(1, 3, 'quiz', true, invalid), RangeError);
  }
  assert.throws(() => calculateActivityReward(-1, 3, 'quiz', false), RangeError);
});

test('a non-scenario activity receives answer points but no scenario bonus', () => {
  assert.equal(calculateActivityReward(2, 3, 'quiz', false).pointsAwarded, 20);
});

/* Original expected result for unchanged full-score practice remains zero. */
test('a repeated full score awards no additional points', () => {
  assert.deepEqual(calculateActivityReward(3, 3, 'scenario-quiz', true, 3), {
    score: 3,
    totalQuestions: 3,
    pointsAwarded: 0,
    completionBonus: 0,
    firstCompletion: false,
  });
});

test('invalid score counts are rejected', () => {
  assert.throws(() => calculateActivityReward(4, 3, 'scenario', false), RangeError);
  assert.throws(() => calculateActivityReward(1.5, 3, 'scenario', false), TypeError);
});
