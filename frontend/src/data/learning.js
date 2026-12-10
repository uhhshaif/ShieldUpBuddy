import { httpsCallable } from 'firebase/functions';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db, functions } from '../firebase.js';
import { mapActivityQuestionSnapshots, validateActivityQuestionIds } from './questionValidation.js';

export async function loadTopics() {
  const [topicSnapshot, activitySnapshot] = await Promise.all([
    getDocs(query(collection(db, 'topics'), where('active', '==', true))),
    getDocs(query(collection(db, 'activities'), where('status', '==', 'published'))),
  ]);
  const activitiesByTopic = new Map();
  for (const activityDocument of activitySnapshot.docs) {
    const activity = { ...activityDocument.data(), id: activityDocument.id, questions: [] };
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
  const safeTextSize = ['normal', 'large', 'extra'].includes(textSize) ? textSize : 'normal';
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
  if (!['normal', 'large', 'extra'].includes(textSize)) {
    throw new Error('Choose one of the available reading sizes.');
  }
  await updateDoc(doc(db, 'users', uid), { textSize });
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

export async function submitActivityAttempt(attempt) {
  const call = httpsCallable(functions, 'submitActivityAttempt');
  const result = await call(attempt);
  return result.data;
}

export async function loadLearningProgress(uid, topics) {
  const [userSnapshot, progressSnapshot, attemptSnapshot, userBadgeSnapshot] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDocs(query(collection(db, 'progress'), where('userId', '==', uid))),
    getDocs(query(collection(db, 'attempts'), where('userId', '==', uid))),
    getDocs(query(collection(db, 'userBadges'), where('userId', '==', uid))),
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
      const max = activity.questionIds?.length ?? 0;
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
    return { topicId: topic.id, title: topic.title, complete, completedActivityIds, requiredActivityIds };
  });

  const earnedBadgeIds = userBadgeSnapshot.docs.map((item) => item.data().badgeId);
  const badgeDocuments = await Promise.all(earnedBadgeIds.map((badgeId) => getDoc(doc(db, 'badges', badgeId))));
  const badges = badgeDocuments
    .filter((item) => item.exists())
    .map((item) => ({ ...item.data(), id: item.id }));

  const totalCorrect = attempts.reduce((total, attempt) => total + (Number(attempt.score) || 0), 0);
  const totalQuestions = attempts.reduce((total, attempt) => total + (Number(attempt.totalQuestions) || 0), 0);
  return {
    profileExists: userSnapshot.exists(),
    totalPoints: Number(userSnapshot.data()?.totalPoints) || 0,
    completedTopics: topicProgress.filter((topic) => topic.complete).length,
    totalTopics: topics.length,
    attempts,
    topicProgress,
    totalCorrect,
    totalQuestions,
    activityProgress,
    badges,
  };
}
