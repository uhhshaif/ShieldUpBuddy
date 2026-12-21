import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { EQUIPPABLE_TYPES, REWARD_CATALOG, spendableBalance, type RewardType } from './rewardCatalog';

const db = getFirestore();
export const USER_REWARDS_COLLECTION = 'userRewards';

function requireLearner(request: CallableRequest<unknown>): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in before redeeming rewards.');
  return uid;
}

function requireFields(data: unknown, allowed: string[]): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some((key) => !allowed.includes(key))) {
    throw new HttpsError('invalid-argument', 'The reward request is malformed.');
  }
  return data as Record<string, unknown>;
}

const ownedRef = (uid: string, rewardId: string) => db.collection(USER_REWARDS_COLLECTION).doc(`${uid}_${rewardId}`);

/**
 * Spends points on one reward. Each reward can be owned once, so retrying or
 * double-tapping never charges twice. Profile pictures and colour styles are switched on straight away.
 */
export const redeemReward = onCall(async (request) => {
  const uid = requireLearner(request);
  const input = requireFields(request.data, ['rewardId']);
  const rewardId = typeof input.rewardId === 'string' ? input.rewardId : '';
  const reward = Object.prototype.hasOwnProperty.call(REWARD_CATALOG, rewardId) ? REWARD_CATALOG[rewardId] : undefined;
  if (!reward) throw new HttpsError('not-found', 'This reward is not available.');
  const userRef = db.collection('users').doc(uid);

  return db.runTransaction(async (transaction) => {
    const [userSnapshot, ownedSnapshot] = await Promise.all([transaction.get(userRef), transaction.get(ownedRef(uid, rewardId))]);
    if (!userSnapshot.exists) throw new HttpsError('failed-precondition', 'Your learning profile is missing.');
    const user = userSnapshot.data() ?? {};
    const balance = spendableBalance(user.totalPoints, user.pointsSpent);
    if (balance === null) throw new HttpsError('failed-precondition', 'Your points balance needs attention. Please contact support.');
    const pointsSpent = (user.pointsSpent ?? 0) as number;
    if (ownedSnapshot.exists) {
      return { rewardId, alreadyOwned: true, cost: 0, balance, pointsSpent, totalPoints: user.totalPoints ?? 0 };
    }
    if (reward.cost > balance) {
      throw new HttpsError('failed-precondition', `You need ${reward.cost - balance} more points for this reward.`, { reason: 'not-enough-points', balance, cost: reward.cost });
    }
    transaction.create(ownedRef(uid, rewardId), { userId: uid, rewardId, type: reward.type, cost: reward.cost, redeemedAt: FieldValue.serverTimestamp() });
    const changes: Record<string, unknown> = { pointsSpent: pointsSpent + reward.cost };
    if (EQUIPPABLE_TYPES.includes(reward.type)) changes[`equipped.${reward.type}`] = rewardId;
    transaction.update(userRef, changes);
    return { rewardId, alreadyOwned: false, cost: reward.cost, balance: balance - reward.cost, pointsSpent: pointsSpent + reward.cost, totalPoints: user.totalPoints ?? 0 };
  });
});

/** Switches an owned profile picture or colour style on, or back to the default (rewardId null). */
export const equipReward = onCall(async (request) => {
  const uid = requireLearner(request);
  const input = requireFields(request.data, ['type', 'rewardId']);
  const type = input.type as RewardType;
  if (!EQUIPPABLE_TYPES.includes(type)) throw new HttpsError('invalid-argument', 'Only profile pictures and colour styles can be switched on.');
  const rewardId = input.rewardId;
  if (rewardId !== null && (typeof rewardId !== 'string' || REWARD_CATALOG[rewardId]?.type !== type)) {
    throw new HttpsError('invalid-argument', 'Choose one of your rewards of this kind.');
  }
  const userRef = db.collection('users').doc(uid);
  return db.runTransaction(async (transaction) => {
    const [userSnapshot, ownedSnapshot] = await Promise.all([
      transaction.get(userRef), rewardId === null ? Promise.resolve(null) : transaction.get(ownedRef(uid, rewardId as string)),
    ]);
    if (!userSnapshot.exists) throw new HttpsError('failed-precondition', 'Your learning profile is missing.');
    if (ownedSnapshot && !ownedSnapshot.exists) throw new HttpsError('permission-denied', 'Redeem this reward before using it.');
    transaction.update(userRef, { [`equipped.${type}`]: rewardId });
    return { type, rewardId };
  });
});
