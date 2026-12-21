const test = require('node:test');
const assert = require('node:assert/strict');
const { requireAdmin } = require('../lib/adminAuth.js');

const rejectsWith = (auth, code) => assert.throws(() => requireAdmin(auth), (error) => error.code === code);

test('signed-out callers are rejected as unauthenticated', () => {
  rejectsWith(undefined, 'unauthenticated');
  rejectsWith(null, 'unauthenticated');
  rejectsWith({ token: { admin: true } }, 'unauthenticated');
});

test('learners without the admin claim are denied', () => {
  rejectsWith({ uid: 'learner', token: {} }, 'permission-denied');
  rejectsWith({ uid: 'learner' }, 'permission-denied');
  rejectsWith({ uid: 'learner', token: { admin: false } }, 'permission-denied');
});

test('only the exact boolean admin claim counts; look-alikes and the retired reviewer claim are denied', () => {
  for (const admin of ['true', 1, 'yes', {}, [true]]) rejectsWith({ uid: 'learner', token: { admin } }, 'permission-denied');
  rejectsWith({ uid: 'learner', token: { reviewer: true, role: 'admin' } }, 'permission-denied');
});

test('an administrator is allowed and identified by UID', () => {
  assert.equal(requireAdmin({ uid: 'admin-uid', token: { admin: true } }), 'admin-uid');
});
