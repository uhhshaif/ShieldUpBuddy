import { FieldValue, type Firestore } from 'firebase-admin/firestore';

interface LegacyAnswerResult {
  questionId: string;
  selectedOptionId: string;
  isCorrect: boolean;
}

interface LegacyAttempt {
  userId?: unknown;
  activityId?: unknown;
  answerResults?: unknown;
  [key: string]: unknown;
}

function validateLegacy(attempt: LegacyAttempt): LegacyAnswerResult[] {
  if (typeof attempt.userId !== 'string' || !attempt.userId
    || typeof attempt.activityId !== 'string' || !attempt.activityId
    || !Array.isArray(attempt.answerResults) || attempt.answerResults.length < 1) {
    throw new Error('Legacy attempt is missing userId, activityId, or answerResults.');
  }
  const answers = attempt.answerResults.map((result: unknown) => {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Legacy answer result is malformed.');
    }
    const answer = result as Record<string, unknown>;
    if (typeof answer.questionId !== 'string' || !answer.questionId
      || typeof answer.selectedOptionId !== 'string' || !answer.selectedOptionId
      || typeof answer.isCorrect !== 'boolean') {
      throw new Error('Legacy answer result is missing questionId, selectedOptionId, or isCorrect.');
    }
    return { questionId: answer.questionId, selectedOptionId: answer.selectedOptionId, isCorrect: answer.isCorrect };
  });
  if (new Set(answers.map((answer) => answer.questionId)).size !== answers.length) {
    throw new Error('Legacy answer results contain duplicate question IDs.');
  }
  return answers;
}

function sameDetails(details: Record<string, unknown>, attempt: LegacyAttempt, answers: LegacyAnswerResult[]): boolean {
  if (details.userId !== attempt.userId || details.activityId !== attempt.activityId || !Array.isArray(details.answerResults)) return false;
  try {
    const saved = validateLegacy({ ...details, answerResults: details.answerResults });
    return JSON.stringify(saved) === JSON.stringify(answers);
  } catch {
    return false;
  }
}

export async function migrateLegacyAttempt(db: Firestore, attemptId: string, apply: boolean): Promise<'migrated' | 'already-migrated' | 'clean'> {
  const attemptRef = db.collection('attempts').doc(attemptId);
  const detailsRef = db.collection('attemptDetails').doc(attemptId);

  if (!apply) {
    const [attemptSnapshot, detailsSnapshot] = await Promise.all([attemptRef.get(), detailsRef.get()]);
    if (!attemptSnapshot.exists) throw new Error('Attempt document no longer exists.');
    const attempt = attemptSnapshot.data() as LegacyAttempt;
    if (!Object.hasOwn(attempt, 'answerResults')) return 'clean';
    const answers = validateLegacy(attempt);
    if (detailsSnapshot.exists && !sameDetails(detailsSnapshot.data() ?? {}, attempt, answers)) {
      throw new Error('Existing private attempt details conflict with the legacy answer results.');
    }
    return 'migrated';
  }

  return db.runTransaction(async (transaction) => {
    const [attemptSnapshot, detailsSnapshot] = await Promise.all([
      transaction.get(attemptRef), transaction.get(detailsRef),
    ]);
    if (!attemptSnapshot.exists) throw new Error('Attempt document no longer exists.');
    const attempt = attemptSnapshot.data() as LegacyAttempt;
    if (!Object.hasOwn(attempt, 'answerResults')) return 'clean';
    const answers = validateLegacy(attempt);

    if (detailsSnapshot.exists) {
      if (!sameDetails(detailsSnapshot.data() ?? {}, attempt, answers)) {
        throw new Error('Existing private attempt details conflict with the legacy answer results.');
      }
    } else {
      transaction.create(detailsRef, {
        userId: attempt.userId,
        activityId: attempt.activityId,
        answerResults: answers,
        ...(attempt.completedAt !== undefined ? { createdAt: attempt.completedAt } : {}),
      });
    }
    transaction.update(attemptRef, { answerResults: FieldValue.delete() });
    return 'migrated';
  });
}
