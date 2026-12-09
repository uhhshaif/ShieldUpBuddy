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

test('repeated practice awards no additional points', () => {
  assert.deepEqual(calculateActivityReward(3, 3, 'scenario-quiz', true), {
    score: 3,
    totalQuestions: 3,
    pointsAwarded: 0,
    completionBonus: 0,
    firstCompletion: false,
  });
});

test('a non-scenario activity receives answer points but no scenario bonus', () => {
  assert.equal(calculateActivityReward(2, 3, 'quiz', false).pointsAwarded, 20);
});

test('invalid score counts are rejected', () => {
  assert.throws(() => calculateActivityReward(4, 3, 'scenario', false), RangeError);
  assert.throws(() => calculateActivityReward(1.5, 3, 'scenario', false), TypeError);
});
