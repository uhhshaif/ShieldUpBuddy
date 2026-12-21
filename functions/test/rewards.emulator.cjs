// Redeeming rewards with points through the real redeemReward / equipReward Functions on a throwaway emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { requireThrowawayEmulator } = require('./fixtures/emulatorSeed.cjs');

requireThrowawayEmulator();
const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const app = initializeApp({ projectId }, `rewards-${Date.now()}`);
const db = getFirestore(app);
const host = process.env.FIREBASE_EMULATOR_HOST || '127.0.0.1';
const baseUrl = `http://${host}:${process.env.FUNCTIONS_EMULATOR_PORT || '5001'}/${projectId}/us-central1`;
const authUrl = `http://${host}:${process.env.AUTH_EMULATOR_PORT || '9099'}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`;

async function learnerWith(totalPoints) {
  const response = await fetch(authUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
  const identity = await response.json();
  await db.collection('users').doc(identity.localId).create({ displayName: 'Reward Learner', textSize: 'normal', totalPoints, createdAt: FieldValue.serverTimestamp() });
  return identity;
}
async function call(learner, name, data) {
  const response = await fetch(`${baseUrl}/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(learner ? { authorization: `Bearer ${learner.idToken}` } : {}) }, body: JSON.stringify({ data }) });
  return response.json();
}
const user = async (learner) => (await db.collection('users').doc(learner.localId).get()).data();

test('redeeming spends from the balance, never from points earned, and never charges twice', async () => {
  const learner = await learnerWith(200);
  const first = (await call(learner, 'redeemReward', { rewardId: 'story-phone' })).result;
  assert.deepEqual({ cost: first.cost, balance: first.balance, alreadyOwned: first.alreadyOwned }, { cost: 100, balance: 100, alreadyOwned: false });
  let saved = await user(learner);
  assert.equal(saved.totalPoints, 200, 'points earned never go down');
  assert.equal(saved.pointsSpent, 100);
  assert.equal(saved.equipped, undefined, 'a story is not something to switch on');

  // A double tap or retry returns the reward without charging again.
  const again = (await call(learner, 'redeemReward', { rewardId: 'story-phone' })).result;
  assert.equal(again.alreadyOwned, true);
  assert.equal((await user(learner)).pointsSpent, 100);
  const [a, b] = await Promise.all([call(learner, 'redeemReward', { rewardId: 'avatar-kopi' }), call(learner, 'redeemReward', { rewardId: 'avatar-kopi' })]);
  assert.ok(a.result && b.result, JSON.stringify([a, b]));
  saved = await user(learner);
  assert.equal(saved.pointsSpent, 150, 'two simultaneous redeems of the same reward charge once');
  assert.equal(saved.equipped.avatar, 'avatar-kopi');

  // Not enough points left: refused with the shortfall, nothing recorded.
  const tooExpensive = await call(learner, 'redeemReward', { rewardId: 'story-shopping' });
  assert.equal(tooExpensive.error?.status, 'FAILED_PRECONDITION');
  assert.equal(tooExpensive.error.details.reason, 'not-enough-points');
  assert.match(tooExpensive.error.message, /need 50 more points/);
  assert.equal((await db.collection('userRewards').doc(`${learner.localId}_story-shopping`).get()).exists, false);

  const owned = await db.collection('userRewards').where('userId', '==', learner.localId).get();
  assert.deepEqual(owned.docs.map((item) => item.data().rewardId).sort(), ['avatar-kopi', 'story-phone']);
});

test('only owned profile pictures and colour styles can be switched on; unknown rewards and signed-out calls are refused', async () => {
  const learner = await learnerWith(60);
  assert.equal((await call(learner, 'equipReward', { type: 'avatar', rewardId: 'avatar-kucing' })).error?.status, 'PERMISSION_DENIED');
  assert.equal((await call(learner, 'equipReward', { type: 'theme', rewardId: 'theme-ocean' })).error?.status, 'PERMISSION_DENIED', 'a colour style must be redeemed first');
  assert.equal((await call(learner, 'equipReward', { type: 'theme', rewardId: 'avatar-kopi' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call(learner, 'redeemReward', { rewardId: 'theme-unknown' })).error?.status, 'NOT_FOUND', 'unknown styles do not exist');
  assert.equal((await call(learner, 'equipReward', { type: 'story', rewardId: 'story-phone' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call(learner, 'equipReward', { type: 'avatar', rewardId: 'story-phone' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call(learner, 'redeemReward', { rewardId: 'free-money' })).error?.status, 'NOT_FOUND');
  assert.equal((await call(learner, 'redeemReward', { rewardId: 'avatar-kopi', cost: 0 })).error?.status, 'INVALID_ARGUMENT', 'the client cannot set a price');
  assert.equal((await call(null, 'redeemReward', { rewardId: 'avatar-kopi' })).error?.status, 'UNAUTHENTICATED');
  await call(learner, 'redeemReward', { rewardId: 'avatar-ikan' });
  assert.equal((await call(learner, 'equipReward', { type: 'avatar', rewardId: null })).result.rewardId, null, 'back to no picture');
  assert.equal((await user(learner)).equipped.avatar, null);
  assert.equal((await call(learner, 'equipReward', { type: 'avatar', rewardId: 'avatar-ikan' })).result.rewardId, 'avatar-ikan');
  assert.equal((await user(learner)).pointsSpent, 50, 'switching never costs points');
});
