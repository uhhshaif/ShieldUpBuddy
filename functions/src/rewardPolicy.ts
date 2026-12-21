export const REQUIRED_TOPIC_IDS = [
  'phone',
  'phishing',
  'shopping',
  'relationship',
  'investment',
  'family',
  'passwords',
] as const;

/** A level counts as completed (passed) at 60% or more: 3 of 5, or 2 of 3 for the older starter sets. */
export const PASS_RATIO = 0.6;
export const POINTS_PER_CORRECT_ANSWER = 10;
export const PASS_BONUS = 20;

export function passMark(totalQuestions: number): number {
  return Math.ceil(totalQuestions * PASS_RATIO - 1e-9);
}

export function hasPassed(correctAnswers: number, totalQuestions: number): boolean {
  return correctAnswers >= passMark(totalQuestions);
}

export interface RewardCalculation {
  score: number;
  totalQuestions: number;
  /** answerPoints + passBonus */
  pointsAwarded: number;
  /** 10 points for each correct answer above the previous best score. */
  answerPoints: number;
  /** One-time 20 points the first time this level is passed. */
  passBonus: number;
  /** Kept for compatibility with older clients: the same value as passBonus. */
  completionBonus: number;
  passed: boolean;
  passMark: number;
  /** True only on the attempt that first passes (completes) the level. */
  firstCompletion: boolean;
}

/**
 * Rewards for one attempt at one level (one difficulty of one topic):
 * - 10 points per correct answer above the learner's previous best score (no farming, no deductions);
 * - a one-time 20-point pass bonus the first time the learner scores at least the pass mark;
 * - attempts below the pass mark still earn answer points but do not complete the level.
 * alreadyCompleted means the level was completed before (passed, or finished under the earlier rule).
 */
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

  const passed = hasPassed(correctAnswers, totalQuestions);
  const firstCompletion = passed && !alreadyCompleted;
  const passBonus = firstCompletion && ['scenario', 'scenario-quiz'].includes(activityType) ? PASS_BONUS : 0;
  // Answer points only for a new best score. The transaction caller persists the
  // maximum score and makes an identical attempt ID idempotent.
  const answerPoints = Math.max(0, correctAnswers - previousBestScore) * POINTS_PER_CORRECT_ANSWER;

  return {
    score: correctAnswers,
    totalQuestions,
    pointsAwarded: answerPoints + passBonus,
    answerPoints,
    passBonus,
    completionBonus: passBonus,
    passed,
    passMark: passMark(totalQuestions),
    firstCompletion,
  };
}
