// Pure helpers for the My progress page (no Firebase imports, so they are unit-testable).

export const LEVELS = ['easy', 'medium', 'hard'];
export const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/**
 * Questions shown in one attempt. A level's bank (questionIds) can hold more; the server
 * draws this many per attempt. Older activities without questionsPerAttempt show every question.
 */
export function attemptSize(activity) {
  const bankSize = Array.isArray(activity?.questionIds) ? activity.questionIds.length : 0;
  const perAttempt = activity?.questionsPerAttempt;
  return Number.isSafeInteger(perAttempt) && perAttempt >= 1 ? Math.min(perAttempt, bankSize) : bankSize;
}

/**
 * Suggests one level to try next: carry on in a topic the learner has started,
 * otherwise begin the next topic. Returns null when every available level is done.
 */
export function suggestNextLevel(topicProgress) {
  const openLevel = (topic) => topic.levels.find((level) => level.available && !level.completed);
  const started = topicProgress.find((topic) => topic.levels.some((level) => level.completed) && openLevel(topic));
  const topic = started ?? topicProgress.find((item) => openLevel(item));
  if (!topic) return null;
  const level = openLevel(topic);
  return { topicId: topic.topicId, topicTitle: topic.title, difficulty: level.difficulty, inProgress: Boolean(started) };
}

/**
 * Every badge, earned or not, in topic order with the Champion badge last.
 * Locked badges carry the learner's progress toward them.
 */
export function buildBadgeCatalog(badgeDefinitions, earnedAt, topicProgress) {
  const topicOrder = topicProgress.map((topic) => topic.topicId);
  const rank = (badge) => {
    if (badge.criterionType === 'all_topics_complete') return topicOrder.length + 1;
    const index = topicOrder.indexOf(badge.criterionValue);
    return index < 0 ? topicOrder.length : index;
  };
  return badgeDefinitions
    .map((badge) => {
      const earned = earnedAt.has(badge.id);
      let progress;
      if (badge.criterionType === 'topic_complete') {
        const topic = topicProgress.find((item) => item.topicId === badge.criterionValue);
        const levels = topic?.levels.filter((level) => level.available) ?? [];
        progress = { done: levels.filter((level) => level.completed).length, total: levels.length, unit: 'levels', topicId: topic?.topicId ?? null };
      } else if (badge.criterionType === 'all_topics_complete') {
        progress = { done: topicProgress.filter((topic) => topic.complete).length, total: topicProgress.length, unit: 'topics', topicId: null };
      } else {
        progress = { done: 0, total: 0, unit: '', topicId: null };
      }
      return { ...badge, earned, earnedAt: earned ? earnedAt.get(badge.id) : null, progress };
    })
    .sort((a, b) => rank(a) - rank(b));
}

/** Must match functions/src/rewardPolicy.ts: a level is passed at 60% (3 of 5). */
export const PASS_RATIO = 0.6;
/** Display copies of functions/src/rewardPolicy.ts; the backend awards the real points. */
export const POINTS_PER_CORRECT_ANSWER = 10;
export const PASS_BONUS = 20;
/** Activity types that earn PASS_BONUS on first pass (as in rewardPolicy.ts). */
export const BONUS_ACTIVITY_TYPES = ['scenario', 'scenario-quiz'];
export function passMark(totalQuestions) {
  return Math.ceil(totalQuestions * PASS_RATIO - 1e-9);
}

/**
 * Plain-language summary of an attempt result for the results screen.
 * The backend decides the points; this only explains them.
 */
export function describeAttempt(result) {
  const total = result.totalQuestions;
  const mark = result.passMark ?? passMark(total);
  const passed = result.passed ?? result.score >= mark;
  const previous = typeof result.previousBestScore === 'number' ? result.previousBestScore : null;
  let headline;
  if (passed && result.firstCompletion) headline = 'Level passed!';
  else if (passed) headline = result.score === total ? 'Full marks!' : 'Well done!';
  else headline = 'Almost there';
  let bestNote = null;
  if (result.replayed) bestNote = 'This attempt was already saved, so no points were added again.';
  else if (previous !== null && previous > 0) {
    if (result.score > previous) bestNote = `New best score! Your previous best was ${previous} of ${total}.`;
    else if (result.score === total) bestNote = 'You matched your perfect score. There are no more points to earn on this level.';
    else if (result.score === previous) bestNote = `You matched your best of ${previous} of ${total}. Get ${total - previous === 1 ? 'one more answer' : 'more answers'} right next time to earn more points.`;
    else bestNote = `Your best is still ${previous} of ${total}. Beat it next time to earn more points.`;
  }
  return {
    passed,
    passMark: mark,
    headline,
    message: passed
      ? (result.score === total ? 'You got every answer right.' : `You passed this level with ${result.score} of ${total}.`)
      : `You need ${mark} of ${total} to pass this level. Read the explanations and try again. There is no penalty for trying again.`,
    bestNote,
  };
}
