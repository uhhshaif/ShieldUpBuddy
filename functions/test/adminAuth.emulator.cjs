// Administrator authorization for the question-generation Functions, on a
// throwaway emulator. No request here can reach Gemini even if authorization
// were broken: every generateQuestionSet call either has invalid input or
// targets a set that is already published (refused before quota and AI calls).
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { setAdminClaim } = require('../lib/adminAuth.js');
const { requireThrowawayEmulator, resetGeneratedContent, seedTopicsWithLegacyEasy } = require('./fixtures/emulatorSeed.cjs');

requireThrowawayEmulator();
const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const app = initializeApp({ projectId }, `admin-auth-emulator-${Date.now()}`);
const db = getFirestore(app);
const adminAuth = getAuth(app);
const host = process.env.FIREBASE_EMULATOR_HOST || '127.0.0.1';
const baseUrl = `http://${host}:${process.env.FUNCTIONS_EMULATOR_PORT || '5001'}/${projectId}/us-central1`;
const authBase = `http://${host}:${process.env.AUTH_EMULATOR_PORT || '9099'}/identitytoolkit.googleapis.com/v1/accounts`;
const suffix = `${Date.now()}`;
const publishedSet = { topicId: 'phone', difficulty: 'easy' };

async function authRequest(action, body) {
  const response = await fetch(`${authBase}:${action}?key=fake-api-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, returnSecureToken: true }) });
  const data = await response.json();
  assert.ok(response.ok, JSON.stringify(data));
  return data;
}
async function createAccount(label) {
  const email = `${label}-${suffix}@example.test`;
  const password = randomUUID(); // throwaway fixture password, never hard-coded
  const created = await authRequest('signUp', { email, password });
  return { email, password, uid: created.localId, idToken: created.idToken };
}
const freshToken = async (account) => (await authRequest('signInWithPassword', { email: account.email, password: account.password })).idToken;
async function call(name, token, data) {
  const response = await fetch(`${baseUrl}/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return response.json();
}
const errorStatus = (body) => body.error?.status;
const limitDoc = (uid) => db.collection('questionGenerationLimits').doc(uid).get();

test.before(async () => {
  await resetGeneratedContent(db);
  await seedTopicsWithLegacyEasy(db, `auth${suffix}`);
  await db.collection('activities').doc('ai-phone-easy-v1').set({
    topicId: 'phone', type: 'scenario-quiz', difficulty: 'easy', status: 'published', source: 'mock-generated', questionIds: [], questionCount: 0, version: 1,
  });
});

test('signed-out callers cannot view status or generate', async () => {
  assert.equal(errorStatus(await call('getQuestionGenerationStatus', null, {})), 'UNAUTHENTICATED');
  assert.equal(errorStatus(await call('generateQuestionSet', null, publishedSet)), 'UNAUTHENTICATED');
});

test('learners are denied before validation and never consume generation quota', async () => {
  const learner = await createAccount('learner');
  assert.equal(errorStatus(await call('getQuestionGenerationStatus', learner.idToken, {})), 'PERMISSION_DENIED');
  for (const data of [publishedSet, { ...publishedSet, regenerate: false }, { topicId: 'unknown-topic', difficulty: 'medium' }, { topicId: 'phone', difficulty: 'adaptive' }]) {
    assert.equal(errorStatus(await call('generateQuestionSet', learner.idToken, data)), 'PERMISSION_DENIED');
  }
  assert.equal((await limitDoc(learner.uid)).exists, false);
});

test('look-alike claims, including the retired reviewer claim, do not grant admin access', async () => {
  const pretender = await createAccount('pretender');
  await adminAuth.setCustomUserClaims(pretender.uid, { admin: 'true', reviewer: true, role: 'admin' });
  const token = await freshToken(pretender);
  assert.equal(errorStatus(await call('getQuestionGenerationStatus', token, {})), 'PERMISSION_DENIED');
  assert.equal(errorStatus(await call('generateQuestionSet', token, publishedSet)), 'PERMISSION_DENIED');
});

test('an administrator can view all 21 sets and reaches the existing checks without using quota', async () => {
  const admin = await createAccount('admin');
  await adminAuth.setCustomUserClaims(admin.uid, { reviewer: true, fixtureGroup: 'kept' });
  await setAdminClaim(adminAuth, admin.email, true);
  assert.deepEqual((await adminAuth.getUser(admin.uid)).customClaims, { fixtureGroup: 'kept', admin: true }, 'the retired reviewer claim is removed; other claims are kept');
  const token = await freshToken(admin);

  const status = (await call('getQuestionGenerationStatus', token, {})).result;
  assert.equal(status.coverage.length, 21);
  assert.equal(status.coverage.find((entry) => entry.activityId === 'ai-phone-easy-v1').state, 'published');
  assert.deepEqual(status.nextSet && [status.nextSet.topicId, status.nextSet.difficulty], ['phishing', 'easy']);
  assert.equal(status.limit, 3);
  assert.equal(status.remainingRequests, 3);
  assert.equal(status.nextSlotAt, null);

  assert.equal(errorStatus(await call('generateQuestionSet', token, { topicId: 'unknown-topic', difficulty: 'medium' })), 'INVALID_ARGUMENT');
  const duplicate = await call('generateQuestionSet', token, publishedSet);
  assert.equal(errorStatus(duplicate), 'ALREADY_EXISTS');
  assert.equal(duplicate.error.details.reason, 'published');
  assert.equal((await limitDoc(admin.uid)).exists, false, 'refused requests use no hourly allowance');

  const now = Date.now();
  await db.collection('questionGenerationLimits').doc(admin.uid).set({ timestamps: [now - 1000, now - 2000, now - 3000] });
  const limited = (await call('getQuestionGenerationStatus', token, {})).result;
  assert.equal(limited.remainingRequests, 0);
  assert.equal(limited.nextSlotAt, now - 3000 + 3_600_000);

  await setAdminClaim(adminAuth, admin.email, false);
  const revoked = await freshToken(admin);
  assert.equal(errorStatus(await call('getQuestionGenerationStatus', revoked, {})), 'PERMISSION_DENIED');
});

test.after(() => app.delete());
