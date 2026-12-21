const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateActivityReward, passMark, hasPassed, PASS_RATIO } = require('../lib/rewardPolicy.js');

test('the pass mark is 60%: 3 of 5 for generated levels, 2 of 3 for the older starter sets', () => {
  assert.equal(PASS_RATIO, 0.6);
  assert.equal(passMark(5), 3);
  assert.equal(passMark(3), 2);
  assert.equal(passMark(10), 6);
  assert.equal(passMark(1), 1);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((score) => hasPassed(score, 5)), [false, false, false, true, true, true]);
});

test('a first pass awards answer points plus the one-time 20-point pass bonus', () => {
  assert.deepEqual(calculateActivityReward(4, 5, 'scenario-quiz', false), {
    score: 4,
    totalQuestions: 5,
    pointsAwarded: 60,
    answerPoints: 40,
    passBonus: 20,
    completionBonus: 20,
    passed: true,
    passMark: 3,
    firstCompletion: true,
  });
});

test('an attempt below the pass mark earns answer points only and does not complete the level', () => {
  assert.deepEqual(calculateActivityReward(2, 5, 'scenario-quiz', false), {
    score: 2,
    totalQuestions: 5,
    pointsAwarded: 20,
    answerPoints: 20,
    passBonus: 0,
    completionBonus: 0,
    passed: false,
    passMark: 3,
    firstCompletion: false,
  });
  assert.equal(calculateActivityReward(0, 5, 'scenario-quiz', false).pointsAwarded, 0, 'guessing everything wrong earns nothing');
});

test('retry sequence 2 -> 4 -> 4 -> 5 of 5 awards 20, 40, 0, 10 (70 in total, the per-level maximum)', () => {
  const first = calculateActivityReward(2, 5, 'scenario-quiz', false, 0);
  const second = calculateActivityReward(4, 5, 'scenario-quiz', false, 2);
  const third = calculateActivityReward(4, 5, 'scenario-quiz', true, 4);
  const fourth = calculateActivityReward(5, 5, 'scenario-quiz', true, 4);
  assert.deepEqual([first, second, third, fourth].map((r) => r.pointsAwarded), [20, 40, 0, 10]);
  assert.deepEqual([first, second, third, fourth].map((r) => r.firstCompletion), [false, true, false, false]);
  assert.equal(second.passBonus, 20);
  assert.equal(first.pointsAwarded + second.pointsAwarded + third.pointsAwarded + fourth.pointsAwarded, 70);
});

test('the pass bonus is given once: passing again after the level is completed adds no bonus', () => {
  assert.equal(calculateActivityReward(3, 5, 'scenario-quiz', true, 3).pointsAwarded, 0);
  assert.equal(calculateActivityReward(5, 5, 'scenario-quiz', true, 3).pointsAwarded, 20);
  assert.equal(calculateActivityReward(5, 5, 'scenario-quiz', true, 3).passBonus, 0);
});

test('a level completed under the earlier rule (finished below 60%) stays completed and gets no second bonus', () => {
  const reward = calculateActivityReward(1, 3, 'scenario-quiz', true, 1);
  assert.equal(reward.pointsAwarded, 0);
  assert.equal(reward.firstCompletion, false);
});

test('unchanged or lower scores award no answer points and never deduct', () => {
  assert.equal(calculateActivityReward(3, 5, 'scenario-quiz', true, 3).pointsAwarded, 0);
  assert.equal(calculateActivityReward(1, 5, 'scenario-quiz', true, 4).pointsAwarded, 0);
  assert.equal(calculateActivityReward(2, 5, 'scenario-quiz', false, 2).pointsAwarded, 0);
});

test('validates previous best scores and score boundaries', () => {
  assert.equal(calculateActivityReward(0, 3, 'quiz', false, 0).pointsAwarded, 0);
  assert.equal(calculateActivityReward(3, 3, 'quiz', false, 0).pointsAwarded, 30);
  for (const invalid of [-1, 1.5, 4, NaN]) {
    assert.throws(() => calculateActivityReward(1, 3, 'quiz', true, invalid), RangeError);
  }
  assert.throws(() => calculateActivityReward(-1, 3, 'quiz', false), RangeError);
});

test('a non-scenario activity receives answer points but no pass bonus', () => {
  const reward = calculateActivityReward(3, 5, 'quiz', false);
  assert.equal(reward.pointsAwarded, 30);
  assert.equal(reward.passed, true);
  assert.equal(reward.passBonus, 0);
});

test('invalid score counts are rejected', () => {
  assert.throws(() => calculateActivityReward(4, 3, 'scenario', false), RangeError);
  assert.throws(() => calculateActivityReward(1.5, 3, 'scenario', false), TypeError);
});
