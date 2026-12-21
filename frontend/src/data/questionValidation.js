const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_ACTIVITY_QUESTIONS = 100;

export function validateActivityQuestionIds(activityId, questionIds) {
  if (typeof activityId !== 'string' || !ID_PATTERN.test(activityId)) {
    throw new Error('This activity has an invalid ID.');
  }
  if (
    !Array.isArray(questionIds)
    || questionIds.length < 1
    || questionIds.length > MAX_ACTIVITY_QUESTIONS
  ) {
    throw new Error('This activity does not have a valid question list.');
  }
  if (questionIds.some((questionId) => typeof questionId !== 'string' || !ID_PATTERN.test(questionId))) {
    throw new Error('This activity has an invalid question ID.');
  }
  if (new Set(questionIds).size !== questionIds.length) {
    throw new Error('This activity has duplicate question IDs.');
  }
}

export function mapActivityQuestionSnapshots(activityId, questionIds, snapshots) {
  validateActivityQuestionIds(activityId, questionIds);
  if (!Array.isArray(snapshots) || snapshots.length !== questionIds.length) {
    throw new Error('The activity question documents could not be loaded.');
  }

  return snapshots.map((snapshot, index) => {
    const questionId = questionIds[index];
    if (!snapshot || typeof snapshot.exists !== 'function' || !snapshot.exists()) {
      throw new Error(`Question ${questionId} is missing.`);
    }
    if (snapshot.id !== questionId) {
      throw new Error(`Question ${questionId} was loaded from an unexpected document.`);
    }

    const question = snapshot.data();
    if (!question || typeof question !== 'object' || Array.isArray(question)) {
      throw new Error(`Question ${questionId} has invalid content.`);
    }
    if (question.activityId !== activityId) {
      throw new Error(`Question ${questionId} belongs to a different activity.`);
    }
    if (Object.hasOwn(question, 'correctOptionId')) {
      throw new Error(`Question ${questionId} contains restricted answer data.`);
    }

    return { ...question, id: questionId };
  });
}

/**
 * Returns the question with its answer options in a random order, so the position of the
 * correct answer gives nothing away. Answers are checked by option ID, never by position.
 */
export function withShuffledOptions(question, random = Math.random) {
  const options = [...question.options];
  for (let index = options.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [options[index], options[swap]] = [options[swap], options[index]];
  }
  return { ...question, options };
}
