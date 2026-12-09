const test = require('node:test');
const assert = require('node:assert/strict');
const { HttpsError } = require('firebase-functions/v2/https');
const { assertAttemptReplayMatches } = require('../lib/attemptReplay.js');

test('an existing attempt ID cannot be replayed for a different activity', () => {
  const prior = {
    userId: 'learner-1',
    activityId: 'phone-quiz',
    answerResults: [{ questionId: 'question-1', selectedOptionId: 'option-a', isCorrect: true }],
  };
  const answers = [{ questionId: 'question-1', selectedOptionId: 'option-a' }];

  assert.throws(
    () => assertAttemptReplayMatches(prior, 'learner-1', 'phishing-quiz', answers),
    (error) => error instanceof HttpsError
      && error.code === 'failed-precondition'
      && /different activity/.test(error.message),
  );
  assert.doesNotThrow(() => assertAttemptReplayMatches(prior, 'learner-1', 'phone-quiz', answers));
});
