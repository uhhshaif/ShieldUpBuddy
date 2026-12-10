export const REQUIRED_TOPIC_IDS = [
  'phone',
  'phishing',
  'shopping',
  'relationship',
  'investment',
  'family',
  'passwords',
] as const;

export interface RewardCalculation {
  score: number;
  totalQuestions: number;
  pointsAwarded: number;
  completionBonus: number;
  firstCompletion: boolean;
}

export function calculateActivityReward(
  correctAnswers: number,
  totalQuestions: number,
  activityType: string,
  alreadyCompleted: boolean,
  previousBestScore = 0,
): RewardCalculation {
  if (!Number.isInteger(correctAnswers) || !Number.isInteger(totalQuestions)) {
    throw new TypeError('Answer counts must be integers.');
  }
  if (totalQuestions < 1 || correctAnswers < 0 || correctAnswers > totalQuestions) {
    throw new RangeError('Answer counts are outside the valid range.');
  }
  if (!Number.isInteger(previousBestScore) || previousBestScore < 0 || previousBestScore > totalQuestions) {
    throw new RangeError('Previous best score is outside the valid range.');
  }

  const firstCompletion = !alreadyCompleted;
  const completionBonus = firstCompletion && ['scenario', 'scenario-quiz'].includes(activityType) ? 20 : 0;
  // Once the activity is complete, later attempts are practice only. Keep
  // recording scores for learning history, but never award more points.
  const answerPoints = alreadyCompleted ? 0 : Math.max(0, correctAnswers - previousBestScore) * 10;

  return {
    score: correctAnswers,
    totalQuestions,
    pointsAwarded: answerPoints + completionBonus,
    completionBonus,
    firstCompletion,
  };
}
