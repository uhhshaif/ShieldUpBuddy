import { getFirestore, FieldValue, type DocumentData, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { calculateActivityReward, hasPassed, passMark, REQUIRED_TOPIC_IDS } from './rewardPolicy';
import { assertAttemptReplayMatches } from './attemptReplay';
import { consumeAnswerCheck, ANSWER_CHECK_LIMIT } from './answerCheckRateLimit';
import { attemptSize, drawQuestions, DRAWS_COLLECTION } from './questionBank';

const db = getFirestore();
const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
async function enforceAnswerCheckLimit(uid: string): Promise<void> {
  const ref = db.collection('answerCheckWindows').doc(uid);
  const allowed = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const now = Date.now();
    const stored = snapshot.data()?.timestamps;
    if (stored !== undefined && (!Array.isArray(stored) || stored.some((time: unknown) => !Number.isSafeInteger(time)))) {
      throw new HttpsError('failed-precondition', 'Answer-check protection data is invalid. Please retry later.');
    }
    const result = consumeAnswerCheck((stored ?? []) as number[], now);
    transaction.set(ref, { timestamps: result.timestamps });
    return result.allowed;
  });
  if (!allowed) throw new HttpsError('resource-exhausted', `You have reached the limit of ${ANSWER_CHECK_LIMIT} answer checks in the last minute. Please retry when an earlier check expires.`);
}

interface SubmittedAnswer {
  questionId: string;
  selectedOptionId: string;
}

interface AttemptRequest {
  activityId: string;
  attemptId: string;
  answers: SubmittedAnswer[];
}

function requireAuth(request: CallableRequest<unknown>): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in before submitting an answer.');
  return uid;
}

function requireId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new HttpsError('invalid-argument', `${name} is invalid.`);
  }
  return value;
}

function parseAttempt(data: unknown): AttemptRequest {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'The activity submission is malformed.');
  }
  const input = data as Record<string, unknown>;
  if (Object.keys(input).some((key) => !['activityId', 'attemptId', 'answers'].includes(key))) {
    throw new HttpsError('invalid-argument', 'The activity submission contains unexpected fields.');
  }
  if (!Array.isArray(input.answers) || input.answers.length < 1 || input.answers.length > 100) {
    throw new HttpsError('invalid-argument', 'Submit one answer for every activity question.');
  }

  const answers = input.answers.map((value): SubmittedAnswer => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new HttpsError('invalid-argument', 'An answer is malformed.');
    }
    const answer = value as Record<string, unknown>;
    if (Object.keys(answer).length !== 2 || !('questionId' in answer) || !('selectedOptionId' in answer)) {
      throw new HttpsError('invalid-argument', 'An answer must contain a question ID and selected option ID.');
    }
    return {
      questionId: requireId(answer.questionId, 'Question ID'),
      selectedOptionId: requireId(answer.selectedOptionId, 'Option ID'),
    };
  });

  const uniqueQuestions = new Set(answers.map((answer) => answer.questionId));
  if (uniqueQuestions.size !== answers.length) {
    throw new HttpsError('invalid-argument', 'Each question must be submitted exactly once.');
  }

  return {
    activityId: requireId(input.activityId, 'Activity ID'),
    attemptId: requireId(input.attemptId, 'Attempt ID'),
    answers,
  };
}

function publishedActivityData(snapshot: QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot): DocumentData {
  if (!snapshot.exists) throw new HttpsError('not-found', 'This activity is not available.');
  const activity = snapshot.data() ?? {};
  if (activity.status !== 'published') {
    throw new HttpsError('failed-precondition', 'This activity is not published yet.');
  }
  return activity;
}

/** Learners may only use activities whose topic is switched on. */
async function requireActiveTopic(topicId: string): Promise<void> {
  const topicSnapshot = await db.collection('topics').doc(topicId).get();
  if (!topicSnapshot.exists || topicSnapshot.data()?.active !== true) {
    throw new HttpsError('failed-precondition', 'This activity is not available.');
  }
}

function optionIds(question: DocumentData): string[] {
  if (!Array.isArray(question.options) || question.options.length < 2) {
    throw new HttpsError('failed-precondition', 'This activity has invalid question content.');
  }
  const ids = question.options.map((option: unknown) => {
    if (!option || typeof option !== 'object' || Array.isArray(option)) return '';
    const id = (option as Record<string, unknown>).id;
    return typeof id === 'string' && ID_PATTERN.test(id) ? id : '';
  });
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    throw new HttpsError('failed-precondition', 'This activity has invalid answer options.');
  }
  return ids;
}

function completedIds(data: DocumentData | undefined): string[] {
  if (!data) return [];
  if (!Array.isArray(data.completedActivityIds) || data.completedActivityIds.some((id: unknown) => typeof id !== 'string')) {
    throw new HttpsError('failed-precondition', 'Your learning progress needs attention before it can be updated.');
  }
  return data.completedActivityIds;
}

function topicIsComplete(required: string[], completed: string[]): boolean {
  return required.length > 0 && required.every((activityId) => completed.includes(activityId));
}

function bankOf(activity: DocumentData): string[] {
  if (!Array.isArray(activity.questionIds) || activity.questionIds.length < 1 || activity.questionIds.length > 100) {
    throw new HttpsError('failed-precondition', 'This activity has no valid question list.');
  }
  const ids = activity.questionIds.map((id: unknown) => requireId(id, 'Activity question ID')) as string[];
  if (new Set(ids).size !== ids.length) throw new HttpsError('failed-precondition', 'This activity has no valid question list.');
  return ids;
}

/** A bank larger than one attempt must be answered through a server-issued draw. */
const usesDraws = (activity: DocumentData, bank: string[]) => attemptSize(activity) < bank.length;
const drawRef = (uid: string, activityId: string) => db.collection(DRAWS_COLLECTION).doc(`${uid}_${activityId}`);

function validDraw(draw: DocumentData | undefined, uid: string, activityId: string, bank: string[], size: number): string[] | null {
  if (!draw || draw.userId !== uid || draw.activityId !== activityId || !Array.isArray(draw.questionIds)) return null;
  const ids = draw.questionIds as unknown[];
  if (ids.length !== size || ids.some((id) => typeof id !== 'string' || !bank.includes(id)) || new Set(ids).size !== ids.length) return null;
  return ids as string[];
}

/**
 * Starts an attempt: the server picks this attempt's questions from the level's bank
 * (unseen ones first) and remembers them, so the browser cannot choose or swap questions.
 */
export const startActivityAttempt = onCall(async (request) => {
  const uid = requireAuth(request);
  const input = request.data as Record<string, unknown> | undefined;
  if (!input || typeof input !== 'object' || Object.keys(input).some((key) => key !== 'activityId')) {
    throw new HttpsError('invalid-argument', 'The activity request is malformed.');
  }
  const activityId = requireId(input.activityId, 'Activity ID');
  const activity = publishedActivityData(await db.collection('activities').doc(activityId).get());
  if (typeof activity.topicId !== 'string') throw new HttpsError('failed-precondition', 'This activity is not configured correctly.');
  await requireActiveTopic(activity.topicId);
  const bank = bankOf(activity);
  const size = attemptSize(activity);
  const attemptId = db.collection('attempts').doc().id;
  const ref = drawRef(uid, activityId);
  return db.runTransaction(async (transaction) => {
    const previous = (await transaction.get(ref)).data();
    const seen = Array.isArray(previous?.seenQuestionIds) ? previous.seenQuestionIds.filter((id: unknown): id is string => typeof id === 'string') : [];
    const draw = drawQuestions(bank, seen, size);
    transaction.set(ref, {
      userId: uid, activityId, attemptId, questionIds: draw.questionIds, seenQuestionIds: draw.seenQuestionIds,
      bankSize: bank.length, createdAt: FieldValue.serverTimestamp(), consumedAt: null,
    });
    return { attemptId, activityId, questionIds: draw.questionIds, totalQuestions: draw.questionIds.length, bankSize: bank.length };
  });
});

export const checkActivityAnswer = onCall(async (request) => {
  const uid = requireAuth(request);
  await enforceAnswerCheckLimit(uid);
  const input = request.data as Record<string, unknown> | undefined;
  if (!input || Object.keys(input).some((key) => !['activityId', 'questionId', 'selectedOptionId'].includes(key))) {
    throw new HttpsError('invalid-argument', 'The answer submission is malformed.');
  }
  const activityId = requireId(input.activityId, 'Activity ID');
  const questionId = requireId(input.questionId, 'Question ID');
  const selectedOptionId = requireId(input.selectedOptionId, 'Option ID');

  const activityRef = db.collection('activities').doc(activityId);
  const activitySnapshot = await activityRef.get();
  const activity = publishedActivityData(activitySnapshot);
  if (typeof activity.topicId !== 'string') throw new HttpsError('failed-precondition', 'This activity is not configured correctly.');
  if (!Array.isArray(activity.questionIds) || !activity.questionIds.includes(questionId)) {
    throw new HttpsError('not-found', 'This question is not part of the activity.');
  }
  const bank = bankOf(activity);
  if (usesDraws(activity, bank)) {
    // Only the questions drawn for this learner's current attempt can be checked.
    const drawn = validDraw((await drawRef(uid, activityId).get()).data(), uid, activityId, bank, attemptSize(activity));
    if (!drawn?.includes(questionId)) throw new HttpsError('failed-precondition', 'This question is not part of your current attempt. Please start the level again.');
  }
  await requireActiveTopic(activity.topicId);

  const [questionSnapshot, answerSnapshot] = await Promise.all([
    db.collection('questions').doc(questionId).get(),
    db.collection('questionAnswers').doc(questionId).get(),
  ]);
  if (!questionSnapshot.exists || questionSnapshot.data()?.activityId !== activityId) {
    throw new HttpsError('not-found', 'This question is not part of the activity.');
  }
  if (!answerSnapshot.exists) throw new HttpsError('failed-precondition', 'This question is not configured for answer checking.');

  const question = questionSnapshot.data() ?? {};
  const allowedOptions = optionIds(question);
  if (!allowedOptions.includes(selectedOptionId)) {
    throw new HttpsError('invalid-argument', 'Choose one of the available answer options.');
  }
  const correctOptionId = answerSnapshot.data()?.correctOptionId;
  if (typeof correctOptionId !== 'string' || !allowedOptions.includes(correctOptionId)) {
    throw new HttpsError('failed-precondition', 'This question has invalid answer data.');
  }

  // The response deliberately does not include the correct option ID.
  return {
    isCorrect: selectedOptionId === correctOptionId,
    explanation: typeof question.explanation === 'string' ? question.explanation : '',
  };
});

export const submitActivityAttempt = onCall(async (request) => {
  const uid = requireAuth(request);
  const submission = parseAttempt(request.data);
  const attemptRef = db.collection('attempts').doc(submission.attemptId);
  const attemptDetailsRef = db.collection('attemptDetails').doc(submission.attemptId);
  const userRef = db.collection('users').doc(uid);
  const activityRef = db.collection('activities').doc(submission.activityId);

  return db.runTransaction(async (transaction) => {
    const existingAttempt = await transaction.get(attemptRef);
    if (existingAttempt.exists) {
      const [priorDetailsSnapshot, currentUser] = await Promise.all([
        transaction.get(attemptDetailsRef), transaction.get(userRef),
      ]);
      assertAttemptReplayMatches(
        priorDetailsSnapshot.data() ?? existingAttempt.data() ?? {},
        uid,
        submission.activityId,
        submission.answers,
      );
      if (!currentUser.exists) throw new HttpsError('failed-precondition', 'Your learning profile is missing. Please contact support before retrying.');
      const prior = existingAttempt.data() ?? {};
      return {
        attemptId: submission.attemptId,
        score: prior.score,
        totalQuestions: prior.totalQuestions,
        pointsAwarded: prior.pointsAwarded,
        answerPoints: typeof prior.answerPoints === 'number' ? prior.answerPoints : null,
        passBonus: typeof prior.passBonus === 'number' ? prior.passBonus : null,
        passed: typeof prior.passed === 'boolean' ? prior.passed : hasPassed(prior.score, prior.totalQuestions),
        passMark: passMark(prior.totalQuestions),
        previousBestScore: typeof prior.previousBestScore === 'number' ? prior.previousBestScore : null,
        firstCompletion: prior.firstCompletedAttempt === true,
        totalPoints: currentUser.data()?.totalPoints ?? 0,
        newBadgeIds: [],
        replayed: true,
      };
    }

    const [activitySnapshot, userSnapshot, drawSnapshot] = await Promise.all([
      transaction.get(activityRef),
      transaction.get(userRef),
      transaction.get(drawRef(uid, submission.activityId)),
    ]);
    if (!userSnapshot.exists) {
      throw new HttpsError('failed-precondition', 'Your learning profile is missing. Please contact support before submitting this activity.');
    }

    const activity = publishedActivityData(activitySnapshot);
    const topicId = requireId(activity.topicId, 'Activity topic ID');
    if (!REQUIRED_TOPIC_IDS.includes(topicId as (typeof REQUIRED_TOPIC_IDS)[number])) {
      throw new HttpsError('failed-precondition', 'This activity is not linked to a required learning topic.');
    }
    const bank = bankOf(activity);
    const size = attemptSize(activity);
    const draw = drawSnapshot.data();
    const drawn = draw?.attemptId === submission.attemptId && draw?.consumedAt == null
      ? validDraw(draw, uid, submission.activityId, bank, size) : null;
    if (usesDraws(activity, bank) && !drawn) {
      throw new HttpsError('failed-precondition', 'This attempt was not started on the server or has already been used. Please start the level again.');
    }
    // A level whose bank fits in one attempt (older sets) is answered in full, as before.
    const questionIds = drawn ?? bank;
    if (questionIds.length !== submission.answers.length) {
      throw new HttpsError('invalid-argument', 'Answer every activity question exactly once.');
    }
    const submittedByQuestion = new Map(submission.answers.map((answer) => [answer.questionId, answer.selectedOptionId]));
    if (questionIds.some((questionId) => !submittedByQuestion.has(questionId))) {
      throw new HttpsError('invalid-argument', 'Answer every activity question exactly once.');
    }

    const questionRefs = questionIds.map((questionId) => db.collection('questions').doc(questionId));
    const answerRefs = questionIds.map((questionId) => db.collection('questionAnswers').doc(questionId));
    const topicRefs = REQUIRED_TOPIC_IDS.map((id) => db.collection('topics').doc(id));
    const progressRefs = REQUIRED_TOPIC_IDS.map((id) => db.collection('progress').doc(`${uid}_${id}`));
    const [topicSnapshots, progressSnapshots, questionSnapshots, answerSnapshots] = await Promise.all([
      Promise.all(topicRefs.map((ref) => transaction.get(ref))),
      Promise.all(progressRefs.map((ref) => transaction.get(ref))),
      Promise.all(questionRefs.map((ref) => transaction.get(ref))),
      Promise.all(answerRefs.map((ref) => transaction.get(ref))),
    ]);

    const currentTopicIndex = REQUIRED_TOPIC_IDS.indexOf(topicId as (typeof REQUIRED_TOPIC_IDS)[number]);
    const topicSnapshot = topicSnapshots[currentTopicIndex];
    if (!topicSnapshot.exists || topicSnapshot.data()?.active !== true) {
      throw new HttpsError('failed-precondition', 'This activity topic is not active.');
    }
    const topicData = topicSnapshot.data() ?? {};
    const requiredActivityIds = topicData.requiredActivityIds;
    if (!Array.isArray(requiredActivityIds) || requiredActivityIds.length < 1 || requiredActivityIds.some((id: unknown) => typeof id !== 'string')) {
      throw new HttpsError('failed-precondition', 'This topic has no valid required activity list.');
    }
    if (!requiredActivityIds.includes(submission.activityId)) {
      throw new HttpsError('failed-precondition', 'This activity is not required for the selected topic.');
    }

    const answerResults = questionIds.map((questionId, index) => {
      const questionSnapshot = questionSnapshots[index];
      const answerSnapshot = answerSnapshots[index];
      if (!questionSnapshot.exists || questionSnapshot.data()?.activityId !== submission.activityId) {
        throw new HttpsError('failed-precondition', 'This activity has an invalid question list.');
      }
      if (!answerSnapshot.exists) throw new HttpsError('failed-precondition', 'This activity is missing answer validation data.');
      const question = questionSnapshot.data() ?? {};
      const allowedOptions = optionIds(question);
      const selectedOptionId = submittedByQuestion.get(questionId);
      const correctOptionId = answerSnapshot.data()?.correctOptionId;
      if (typeof selectedOptionId !== 'string' || !allowedOptions.includes(selectedOptionId)) {
        throw new HttpsError('invalid-argument', 'A submitted option does not belong to its question.');
      }
      if (typeof correctOptionId !== 'string' || !allowedOptions.includes(correctOptionId)) {
        throw new HttpsError('failed-precondition', 'This activity has invalid answer data.');
      }
      return { questionId, selectedOptionId, isCorrect: selectedOptionId === correctOptionId };
    });

    const currentProgressSnapshot = progressSnapshots[currentTopicIndex];
    const existingCompleted = completedIds(currentProgressSnapshot.data());
    const alreadyCompleted = existingCompleted.includes(submission.activityId);
    const correctCount = answerResults.filter((result) => result.isCorrect).length;
    const currentProgress = currentProgressSnapshot.data() ?? {};
    const bestScores = currentProgress.bestScores ?? {};
    if (!bestScores || typeof bestScores !== 'object' || Array.isArray(bestScores)) {
      throw new HttpsError('failed-precondition', 'Saved best scores are invalid; contact support for recovery before retrying.');
    }
    // Saved best scores may include activities that are no longer required
    // (for example archived starter sets). Each one must still be a real
    // activity of this topic with a score inside its question count.
    const savedActivityIds = Object.keys(bestScores);
    if (savedActivityIds.length > 100) {
      throw new HttpsError('failed-precondition', 'Saved best scores are invalid; contact support for recovery before retrying.');
    }
    const savedActivitySnapshots = await Promise.all(savedActivityIds.map((id) => transaction.get(db.collection('activities').doc(id))));
    for (const [index, value] of Object.values(bestScores).entries()) {
      const savedActivity = savedActivitySnapshots[index].data();
      if (!savedActivitySnapshots[index].exists || savedActivity?.topicId !== topicId
        || !Array.isArray(savedActivity.questionIds) || savedActivity.questionIds.length < 1
        || savedActivity.questionIds.length > 100 || !Number.isSafeInteger(value)
        || (value as number) < 0 || (value as number) > savedActivity.questionIds.length) {
        throw new HttpsError('failed-precondition', 'Saved best scores are invalid; contact support for recovery before retrying.');
      }
    }
    const previousBestScore = (bestScores[submission.activityId] ?? 0) as number;
    const reward = calculateActivityReward(correctCount, answerResults.length, activity.type, alreadyCompleted, previousBestScore);
    const nextBestScores = { ...bestScores, [submission.activityId]: Math.max(previousBestScore, correctCount) };
    // A level is completed only by passing it (or if it was already completed before the pass mark existed).
    const nextCompleted = alreadyCompleted || !reward.passed ? existingCompleted : [...existingCompleted, submission.activityId];

    const beforeTopicComplete = topicIsComplete(requiredActivityIds, existingCompleted);
    const afterTopicComplete = topicIsComplete(requiredActivityIds, nextCompleted);
    const candidateBadgeIds: string[] = [];
    if (!beforeTopicComplete && afterTopicComplete) candidateBadgeIds.push(`topic-${topicId}`);

    const isOverallComplete = REQUIRED_TOPIC_IDS.every((id, index) => {
      const topic = topicSnapshots[index].data();
      const required = topic?.requiredActivityIds;
      if (!topicSnapshots[index].exists || topic?.active !== true || !Array.isArray(required)) return false;
      const complete = completedIds(progressSnapshots[index].data());
      const effective = id === topicId ? nextCompleted : complete;
      return topicIsComplete(required, effective);
    });
    const wasOverallComplete = REQUIRED_TOPIC_IDS.every((_topicId, index) => {
      const topic = topicSnapshots[index].data();
      const required = topic?.requiredActivityIds;
      return topicSnapshots[index].exists && topic?.active === true && Array.isArray(required)
        && topicIsComplete(required, completedIds(progressSnapshots[index].data()));
    });
    if (!wasOverallComplete && isOverallComplete) candidateBadgeIds.push('all-topics');

    const candidateBadgeRefs = candidateBadgeIds.map((badgeId) => db.collection('badges').doc(badgeId));
    const userBadgeRefs = candidateBadgeIds.map((badgeId) => db.collection('userBadges').doc(`${uid}_${badgeId}`));
    const [badgeSnapshots, userBadgeSnapshots] = await Promise.all([
      Promise.all(candidateBadgeRefs.map((ref) => transaction.get(ref))),
      Promise.all(userBadgeRefs.map((ref) => transaction.get(ref))),
    ]);
    const newBadgeIds = candidateBadgeIds.filter((badgeId, index) => {
      if (!badgeSnapshots[index].exists) throw new HttpsError('failed-precondition', `Badge definition ${badgeId} is missing.`);
      return !userBadgeSnapshots[index].exists;
    });
    const badgeIndices = newBadgeIds.map((badgeId) => candidateBadgeIds.indexOf(badgeId));
    const oldPoints = userSnapshot.data()?.totalPoints;
    if (!Number.isSafeInteger(oldPoints) || (oldPoints as number) < 0) {
      throw new HttpsError('failed-precondition', 'Your learning profile has an invalid points balance.');
    }
    const totalPoints = (oldPoints as number) + reward.pointsAwarded;

    const attemptData = {
      userId: uid,
      activityId: submission.activityId,
      topicId,
      score: reward.score,
      totalQuestions: reward.totalQuestions,
      pointsAwarded: reward.pointsAwarded,
      answerPoints: reward.answerPoints,
      passBonus: reward.passBonus,
      passed: reward.passed,
      passMark: reward.passMark,
      previousBestScore,
      rewarded: reward.pointsAwarded > 0 || newBadgeIds.length > 0,
      firstCompletedAttempt: reward.firstCompletion,
      completedAt: FieldValue.serverTimestamp(),
    };

    transaction.create(attemptRef, attemptData);
    if (drawn) transaction.update(drawSnapshot.ref, { consumedAt: FieldValue.serverTimestamp() });
    transaction.create(attemptDetailsRef, {
      userId: uid,
      activityId: submission.activityId,
      answerResults,
      ...(drawn ? { drawnQuestionIds: drawn, bankSize: bank.length } : {}),
      createdAt: FieldValue.serverTimestamp(),
    });
    transaction.set(progressRefs[currentTopicIndex], {
      userId: uid,
      topicId,
      currentLevel: currentProgressSnapshot.data()?.currentLevel ?? 'beginner',
      completedActivityIds: nextCompleted,
      bestScores: nextBestScores,
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (reward.pointsAwarded > 0) transaction.update(userRef, { totalPoints });
    for (const index of badgeIndices) {
      const badgeId = candidateBadgeIds[index];
      transaction.create(userBadgeRefs[index], {
        userId: uid,
        badgeId,
        earnedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      attemptId: submission.attemptId,
      score: reward.score,
      totalQuestions: reward.totalQuestions,
      pointsAwarded: reward.pointsAwarded,
      answerPoints: reward.answerPoints,
      passBonus: reward.passBonus,
      passed: reward.passed,
      passMark: reward.passMark,
      previousBestScore,
      bestScore: nextBestScores[submission.activityId],
      levelCompleted: nextCompleted.includes(submission.activityId),
      firstCompletion: reward.firstCompletion,
      totalPoints,
      newBadgeIds,
      replayed: false,
    };
  });
});
