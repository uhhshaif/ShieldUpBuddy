import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapActivityQuestionSnapshots,
  validateActivityQuestionIds,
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
