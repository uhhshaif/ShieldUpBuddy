const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const content = JSON.parse(readFileSync(path.join(__dirname, '../scripts/learningContent.json'), 'utf8'));
const answerKeys = JSON.parse(readFileSync(path.join(__dirname, '../scripts/questionAnswers.json'), 'utf8'));

test('migration source preserves seven topics and all 21 question IDs', () => {
  assert.equal(content.topics.length, 7);
  const questions = content.topics.flatMap((topic) => topic.activities.flatMap((activity) => activity.questions));
  assert.equal(questions.length, 21);
  assert.equal(new Set(questions.map((question) => question.id)).size, 21);
});

test('each activity questionIds list exactly matches question document IDs and source order', () => {
  const activities = content.topics.flatMap((topic) => topic.activities);
  assert.equal(activities.length, 7);

  for (const activity of activities) {
    const questionIds = activity.questions.map((question) => question.id);
    assert.ok(Array.isArray(activity.questionIds), activity.id);
    assert.deepEqual(activity.questionIds, questionIds, activity.id);
    assert.equal(new Set(activity.questionIds).size, activity.questionIds.length, activity.id);
  }
});

test('learner question documents contain no correct-option IDs', () => {
  for (const topic of content.topics) {
    for (const activity of topic.activities) {
      assert.equal(activity.status, 'available');
      for (const question of activity.questions) {
        assert.equal(Object.hasOwn(question, 'correctOptionId'), false);
        assert.equal(Object.hasOwn(question, 'correctIndex'), false);
        assert.ok(question.options.every((option) => Object.hasOwn(option, 'id') && Object.hasOwn(option, 'text')));
      }
    }
  }
});

test('restricted answer keys match every question and a valid option', () => {
  const questions = content.topics.flatMap((topic) => topic.activities.flatMap((activity) => activity.questions));
  assert.deepEqual(Object.keys(answerKeys).sort(), questions.map((question) => question.id).sort());
  for (const question of questions) {
    assert.ok(question.options.some((option) => option.id === answerKeys[question.id]), question.id);
  }
});
