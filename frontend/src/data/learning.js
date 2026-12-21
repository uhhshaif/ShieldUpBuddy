import { httpsCallable } from 'firebase/functions';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db, functions } from '../firebase.js';
import { mapActivityQuestionSnapshots, validateActivityQuestionIds } from './questionValidation.js';
import { LEVELS, attemptSize, buildBadgeCatalog, suggestNextLevel } from './progressSummary.js';

/** Reading sizes a learner can choose (Settings); stored as users/{uid}.textSize. */
export const TEXT_SIZES = ['normal', 'large', 'extra'];

export async function loadTopics() {
  const [topicSnapshot, activitySnapshot] = await Promise.all([
    getDocs(query(collection(db, 'topics'), where('active', '==', true))),
    getDocs(query(collection(db, 'activities'), where('status', '==', 'published'))),
  ]);
  const activitiesByTopic = new Map();
  for (const activityDocument of activitySnapshot.docs) {
    const data = activityDocument.data();
    const activity = { ...data, difficulty: data.difficulty === 'beginner' ? 'easy' : data.difficulty, id: activityDocument.id, questions: [] };
    // Old emulator test fixtures can be left published without learner-facing
    // content. Do not let an incomplete record shadow the real activity.
    if (typeof activity.title !== 'string' || !activity.title.trim()) continue;
    try {
      validateActivityQuestionIds(activity.id, activity.questionIds);
    } catch {
      continue;
    }
    const topicActivities = activitiesByTopic.get(activity.topicId) ?? [];
    topicActivities.push(activity);
    activitiesByTopic.set(activity.topicId, topicActivities);
  }
  return topicSnapshot.docs
    .map((topicDocument) => ({
      ...topicDocument.data(),
      id: topicDocument.id,
      activities: (activitiesByTopic.get(topicDocument.id) ?? []).sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)),
    }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function ensureUserProfile(uid, { displayName, textSize = 'normal' } = {}) {
  const profileRef = doc(db, 'users', uid);
  const current = await getDoc(profileRef);
  if (current.exists()) return current.data();

  const candidateName = String(displayName ?? '').trim().slice(0, 60);
  const safeName = candidateName.length >= 2 ? candidateName : 'Learner';
  const safeTextSize = TEXT_SIZES.includes(textSize) ? textSize : 'normal';
  const newProfile = {
    displayName: safeName,
    textSize: safeTextSize,
    totalPoints: 0,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(profileRef, newProfile);
    return { displayName: safeName, textSize: safeTextSize, totalPoints: 0 };
  } catch (error) {
    // Another tab may have created the profile after our initial read.
    const afterCreate = await getDoc(profileRef);
    if (afterCreate.exists()) return afterCreate.data();
    throw error;
  }
}

export async function saveReadingPreference(uid, textSize) {
  if (!TEXT_SIZES.includes(textSize)) {
    throw new Error('Choose one of the available reading sizes.');
  }
  await updateDoc(doc(db, 'users', uid), { textSize });
}

export async function saveDisplayName(uid, displayName) {
  const name = String(displayName ?? '').trim();
  if (name.length < 2 || name.length > 60) throw new Error('Please use between 2 and 60 characters.');
  await updateDoc(doc(db, 'users', uid), { displayName: name });
  return name;
}

export async function loadActivityQuestions(activityId, questionIds) {
  validateActivityQuestionIds(activityId, questionIds);
  const snapshots = await Promise.all(
    questionIds.map((questionId) => getDoc(doc(db, 'questions', questionId))),
  );
  return mapActivityQuestionSnapshots(activityId, questionIds, snapshots);
}

export async function checkActivityAnswer(answer) {
  const call = httpsCallable(functions, 'checkActivityAnswer');
  const result = await call(answer);
  return result.data;
}

/** Asks the server to draw this attempt's questions from the level's bank. */
export async function startActivityAttempt(activityId) {
  const call = httpsCallable(functions, 'startActivityAttempt');
  const result = await call({ activityId });
  const draw = result.data;
  validateActivityQuestionIds(activityId, draw?.questionIds);
  if (typeof draw.attemptId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(draw.attemptId)) throw new Error('The server returned an invalid attempt.');
  return draw;
}

export async function submitActivityAttempt(attempt) {
  const call = httpsCallable(functions, 'submitActivityAttempt');
  const result = await call(attempt);
  return result.data;
}

export async function loadLearningProgress(uid, topics) {
  const [userSnapshot, progressSnapshot, attemptSnapshot, userBadgeSnapshot, badgeSnapshot] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDocs(query(collection(db, 'progress'), where('userId', '==', uid))),
    getDocs(query(collection(db, 'attempts'), where('userId', '==', uid))),
    getDocs(query(collection(db, 'userBadges'), where('userId', '==', uid))),
    getDocs(collection(db, 'badges')),
  ]);

  const progressByTopic = new Map(progressSnapshot.docs.map((item) => [item.data().topicId, item.data()]));
  const attempts = attemptSnapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
  const activities = new Map();
  for (const attempt of attempts) {
    const entry = activities.get(attempt.activityId) ?? { activityId: attempt.activityId, attempts: [], historicalCorrect: 0, historicalQuestions: 0 };
    entry.attempts.push(attempt);
    if (Number.isSafeInteger(attempt.score) && attempt.score >= 0) entry.historicalCorrect += attempt.score;
    if (Number.isSafeInteger(attempt.totalQuestions) && attempt.totalQuestions >= 0) entry.historicalQuestions += attempt.totalQuestions;
    activities.set(attempt.activityId, entry);
  }
  const activityProgress = [];
  for (const topic of topics) {
    const saved = progressByTopic.get(topic.id);
    for (const activity of topic.activities ?? []) {
      const entry = activities.get(activity.id) ?? { activityId: activity.id, attempts: [], historicalCorrect: 0, historicalQuestions: 0 };
      const byDate = [...entry.attempts].sort((a, b) => (b.completedAt?.toMillis?.() ?? 0) - (a.completedAt?.toMillis?.() ?? 0));
      const max = attemptSize(activity);
      const storedBest = saved?.bestScores?.[activity.id];
      const bestScore = Number.isSafeInteger(storedBest) && storedBest >= 0 && storedBest <= max
        ? storedBest
        : Math.max(0, ...entry.attempts.map((item) => Number.isSafeInteger(item.score) && item.score >= 0 && item.score <= max ? item.score : 0));
      activityProgress.push({ activityId: activity.id, title: activity.title, bestScore, totalQuestions: max,
        bestPercentage: max ? Math.round(bestScore / max * 100) : 0, attemptCount: entry.attempts.length,
        latestScore: byDate[0]?.score ?? null, historicalCorrect: entry.historicalCorrect, historicalQuestions: entry.historicalQuestions });
    }
  }
  const topicProgress = topics.map((topic) => {
    const progress = progressByTopic.get(topic.id);
    const completedActivityIds = Array.isArray(progress?.completedActivityIds) ? progress.completedActivityIds : [];
    const requiredActivityIds = Array.isArray(topic.requiredActivityIds) ? topic.requiredActivityIds : [];
    const complete = requiredActivityIds.length > 0 && requiredActivityIds.every((id) => completedActivityIds.includes(id));
    const completedRequiredActivityIds = requiredActivityIds.filter((id) => completedActivityIds.includes(id));
    const levels = LEVELS.map((difficulty) => {
      const activity = (topic.activities ?? []).find((item) => item.status === 'published' && item.difficulty === difficulty);
      const scores = activity ? activityProgress.find((item) => item.activityId === activity.id) : null;
      return {
        difficulty,
        available: Boolean(activity),
        activityId: activity?.id ?? null,
        completed: Boolean(activity) && completedActivityIds.includes(activity.id),
        bestScore: scores?.bestScore ?? 0,
        totalQuestions: scores?.totalQuestions ?? (activity ? attemptSize(activity) : 0),
        attemptCount: scores?.attemptCount ?? 0,
      };
    });
    return { topicId: topic.id, title: topic.title, complete, completedActivityIds, requiredActivityIds, completedRequiredActivityIds, levels };
  });
  const allLevels = topicProgress.flatMap((topic) => topic.levels.map((level) => ({ ...level, topicId: topic.topicId, topicTitle: topic.title })));
  const nextLevel = suggestNextLevel(topicProgress);

  const earnedAt = new Map(userBadgeSnapshot.docs.map((item) => [item.data().badgeId, item.data().earnedAt?.toMillis?.() ?? null]));
  const badgeCatalog = buildBadgeCatalog(
    badgeSnapshot.docs.map((item) => ({ ...item.data(), id: item.id })),
    earnedAt,
    topicProgress,
  );
  const badges = badgeCatalog.filter((badge) => badge.earned);

  const totalCorrect = attempts.reduce((total, attempt) => total + (Number(attempt.score) || 0), 0);
  const totalQuestions = attempts.reduce((total, attempt) => total + (Number(attempt.totalQuestions) || 0), 0);
  return {
    profileExists: userSnapshot.exists(),
    totalPoints: Number(userSnapshot.data()?.totalPoints) || 0,
    pointsSpent: Number(userSnapshot.data()?.pointsSpent) || 0,
    equipped: { theme: userSnapshot.data()?.equipped?.theme ?? null, avatar: userSnapshot.data()?.equipped?.avatar ?? null },
    completedTopics: topicProgress.filter((topic) => topic.complete).length,
    levelsAvailable: allLevels.filter((level) => level.available).length,
    levelsCompleted: allLevels.filter((level) => level.completed).length,
    nextLevel,
    attempts,
    topicProgress,
    totalCorrect,
    totalQuestions,
    activityProgress,
    badges,
    badgeCatalog,
  };
}

// ------------------------------------------------------------ rewards

/** Rewards this learner has redeemed (read-only to the learner; created by the backend). */
export async function loadOwnedRewards(uid) {
  const snapshot = await getDocs(query(collection(db, 'userRewards'), where('userId', '==', uid)));
  return snapshot.docs.map((item) => item.data().rewardId).filter((id) => typeof id === 'string');
}

/** Spends points on a reward. The backend checks the balance and never charges twice. */
export async function redeemReward(rewardId) {
  const result = await httpsCallable(functions, 'redeemReward')({ rewardId });
  return result.data;
}

/** Switches an owned theme or avatar on (or back to the default with null). */
export async function equipReward(type, rewardId) {
  const result = await httpsCallable(functions, 'equipReward')({ type, rewardId });
  return result.data;
}
