import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapActivityQuestionSnapshots,
  validateActivityQuestionIds,
  withShuffledOptions,
} from '../src/data/questionValidation.js';

const activityId = 'phone-call-quiz';

function snapshot(id, data) {
  return {
    id,
    exists: () => data !== null,
    data: () => data,
  };
}

test('accepts valid unique activity question IDs up to the backend limit', () => {
  assert.doesNotThrow(() => validateActivityQuestionIds(activityId, ['phone-q1', 'phone-q2']));
  assert.doesNotThrow(() => validateActivityQuestionIds(activityId, Array.from({ length: 100 }, (_, i) => `q-${i}`)));
});

test('rejects empty, non-array, duplicate, malformed, and excessive ID lists', () => {
  for (const ids of [undefined, null, 'phone-q1', [], ['phone-q1', 'phone-q1'], ['bad/id'], ['']]) {
    assert.throws(() => validateActivityQuestionIds(activityId, ids));
  }
  assert.throws(() => validateActivityQuestionIds(activityId, Array.from({ length: 101 }, (_, i) => `q-${i}`)));
  assert.throws(() => validateActivityQuestionIds('bad/activity', ['phone-q1']));
});

test('maps individual question snapshots in questionIds order and returns learner-facing fields only', () => {
  const ids = ['phone-q2', 'phone-q1'];
  const questions = mapActivityQuestionSnapshots(activityId, ids, [
    snapshot('phone-q2', { activityId, prompt: 'Second', order: 1 }),
    snapshot('phone-q1', { activityId, prompt: 'First', order: 2 }),
  ]);

  assert.deepEqual(questions.map((question) => question.id), ids);
  assert.deepEqual(questions.map((question) => question.prompt), ['Second', 'First']);
  assert.ok(questions.every((question) => !Object.hasOwn(question, 'correctOptionId')));
});

test('rejects missing documents, unexpected document IDs, wrong activities, and answer-key fields', () => {
  assert.throws(
    () => mapActivityQuestionSnapshots(activityId, ['phone-q1'], [snapshot('phone-q1', null)]),
    /missing/i,
  );
  assert.throws(
    () => mapActivityQuestionSnapshots(activityId, ['phone-q1'], [snapshot('other-q', { activityId })]),
    /unexpected document/i,
  );
  assert.throws(
    () => mapActivityQuestionSnapshots(activityId, ['phone-q1'], [snapshot('phone-q1', { activityId: 'other-quiz' })]),
    /different activity/i,
  );
  assert.throws(
    () => mapActivityQuestionSnapshots(activityId, ['phone-q1'], [snapshot('phone-q1', { activityId, correctOptionId: 'secret' })]),
    /restricted answer data/i,
  );
});

test('answer options are shown in a random order but keep their IDs and text', () => {
  const question = { id: 'q1', prompt: 'What should you do?', options: ['a', 'b', 'c', 'd'].map((id) => ({ id, text: `Option ${id}` })) };
  const shuffled = withShuffledOptions(question, () => 0);
  assert.deepEqual(shuffled.options.map((option) => option.id), ['b', 'c', 'd', 'a']);
  assert.deepEqual(question.options.map((option) => option.id), ['a', 'b', 'c', 'd'], 'the loaded question is not changed');
  assert.equal(shuffled.prompt, question.prompt);
  const firstPosition = new Map();
  for (let run = 0; run < 4000; run += 1) {
    const id = withShuffledOptions(question).options[0].id;
    firstPosition.set(id, (firstPosition.get(id) ?? 0) + 1);
  }
  for (const id of ['a', 'b', 'c', 'd']) assert.ok(firstPosition.get(id) > 800, `option ${id} is first about a quarter of the time`);
  for (const option of shuffled.options) assert.equal(option.text, `Option ${option.id}`);
});
