import { HttpsError } from 'firebase-functions/v2/https';

interface SubmittedAnswer {
  questionId: string;
  selectedOptionId: string;
}

interface PriorAttempt {
  userId?: unknown;
  activityId?: unknown;
  answerResults?: unknown;
}

function sameAnswers(priorResults: unknown, answers: SubmittedAnswer[]): boolean {
  if (!Array.isArray(priorResults) || priorResults.length !== answers.length) return false;
  const prior = new Map(priorResults.map((result: Record<string, unknown>) => [result.questionId, result.selectedOptionId]));
  return answers.every((answer) => prior.get(answer.questionId) === answer.selectedOptionId);
}

export function assertAttemptReplayMatches(
  prior: PriorAttempt,
  uid: string,
  activityId: string,
  answers: SubmittedAnswer[],
): void {
  if (prior.userId !== uid) throw new HttpsError('already-exists', 'This attempt ID has already been used.');
  if (prior.activityId !== activityId) {
    throw new HttpsError('failed-precondition', 'This attempt ID was already used for a different activity.');
  }
  if (!sameAnswers(prior.answerResults, answers)) {
    throw new HttpsError('failed-precondition', 'This attempt ID was already used with different answers.');
  }
}
