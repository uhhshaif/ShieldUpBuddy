const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing');

// Rules Unit Testing's authenticated and unauthenticated contexts expose
// compat Firestore clients with emulator-auth tokens attached.
function doc(db, ...segments) {
  return db.doc(segments.join('/'));
}

function getDoc(reference) {
  return reference.get();
}

function setDoc(reference, data) {
  return reference.set(data);
}

function updateDoc(reference, data) {
  return reference.update(data);
}

const projectId = process.env.GCLOUD_PROJECT || 'demo-shieldupbuddy';
const suffix = randomUUID();
let testEnv;
let fixtureIds;

test.before(async () => {
  const rules = await readFile(path.join(__dirname, '../../firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: process.env.FIREBASE_EMULATOR_HOST || '127.0.0.1',
      port: Number(process.env.FIRESTORE_EMULATOR_PORT || 8080),
      rules,
    },
  });

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    const learnerId = `learner-a-${suffix}`;
    const otherLearnerId = `learner-b-${suffix}`;
    const activityId = `published-${suffix}`;
    const draftActivityId = `draft-${suffix}`;
    const draftQuestionId = `draft-question-${suffix}`;
    const questionId = `question-${suffix}`;
    const keyBearingQuestionId = `question-key-bearing-${suffix}`;

    await Promise.all([
      setDoc(doc(adminDb, 'users', learnerId), {
        displayName: 'Fictional Learner A', textSize: 'normal', totalPoints: 30,
      }),
      setDoc(doc(adminDb, 'users', otherLearnerId), {
        displayName: 'Fictional Learner B', textSize: 'normal', totalPoints: 0,
      }),
      setDoc(doc(adminDb, 'progress', `${learnerId}_phone`), {
        userId: learnerId, topicId: 'phone', currentLevel: 'beginner', completedActivityIds: [],
      }),
      setDoc(doc(adminDb, 'progress', `${otherLearnerId}_phone`), {
        userId: otherLearnerId, topicId: 'phone', currentLevel: 'beginner', completedActivityIds: [],
      }),
      setDoc(doc(adminDb, 'attempts', `attempt-${suffix}`), {
        userId: learnerId, activityId, score: 1, totalQuestions: 1, pointsAwarded: 10,
      }),
      setDoc(doc(adminDb, 'attemptDetails', `attempt-${suffix}`), {
        userId: learnerId, activityId, answerResults: [{ questionId, selectedOptionId: 'a', isCorrect: true }],
      }),
      setDoc(doc(adminDb, 'badges', `topic-${suffix}`), {
        title: 'Fictional topic badge', description: 'Test fixture only.',
      }),
      setDoc(doc(adminDb, 'userBadges', `${learnerId}_topic-${suffix}`), {
        userId: learnerId, badgeId: `topic-${suffix}`,
      }),
      setDoc(doc(adminDb, 'topics', `topic-${suffix}`), {
        title: 'Fictional topic', active: true,
      }),
      setDoc(doc(adminDb, 'activities', activityId), {
        topicId: `topic-${suffix}`, type: 'scenario-quiz', status: 'published', questionIds: [questionId, keyBearingQuestionId],
      }),
      setDoc(doc(adminDb, 'activities', draftActivityId), {
        topicId: `topic-${suffix}`, type: 'scenario-quiz', difficulty: 'medium', status: 'draft', questionIds: [draftQuestionId],
      }),
      setDoc(doc(adminDb, 'questions', questionId), {
        activityId, prompt: 'Fictional test question?', options: [{ id: 'a', text: 'Option A' }],
      }),
      setDoc(doc(adminDb, 'questions', keyBearingQuestionId), {
        activityId, prompt: 'Synthetic question with a forbidden field.',
        options: [{ id: 'a', text: 'Option A' }], correctOptionId: 'a',
      }),
      setDoc(doc(adminDb, 'questionAnswers', questionId), { correctOptionId: 'a' }),
      setDoc(doc(adminDb, 'questions', draftQuestionId), {
        activityId: draftActivityId, prompt: 'Draft-only question?', options: [{ id: 'a', text: 'Private draft option' }],
      }),
    ]);

    fixtureIds = { learnerId, otherLearnerId, activityId, draftActivityId, draftQuestionId, questionId, keyBearingQuestionId };
  });
});

test.after(async () => {
  await testEnv?.cleanup();
});

test('unauthenticated users cannot read learner profiles, progress, or attempts', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  const { learnerId } = fixtureIds;

  await assertFails(getDoc(doc(db, 'users', learnerId)));
  await assertFails(getDoc(doc(db, 'progress', `${learnerId}_phone`)));
  await assertFails(getDoc(doc(db, 'attempts', `attempt-${suffix}`)));
  await assertFails(getDoc(doc(db, 'attemptDetails', `attempt-${suffix}`)));
  await assertFails(getDoc(doc(db, 'userBadges', `${learnerId}_topic-${suffix}`)));
});

test('a learner can read their own profile and progress', async () => {
  const { learnerId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  const profile = await assertSucceeds(getDoc(doc(db, 'users', learnerId)));
  const progress = await assertSucceeds(getDoc(doc(db, 'progress', `${learnerId}_phone`)));
  assert.equal(profile.data().displayName, 'Fictional Learner A');
  assert.equal(progress.data().userId, learnerId);
});

test('owner-filtered progress, attempt, and earned-badge queries satisfy the rules', async () => {
  const { learnerId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  const [progress, attempts, userBadges] = await Promise.all([
    assertSucceeds(db.collection('progress').where('userId', '==', learnerId).get()),
    assertSucceeds(db.collection('attempts').where('userId', '==', learnerId).get()),
    assertSucceeds(db.collection('userBadges').where('userId', '==', learnerId).get()),
  ]);
  assert.equal(progress.size, 1);
  assert.equal(attempts.size, 1);
  assert.equal(userBadges.size, 1);

  await Promise.all([
    assertFails(db.collection('progress').where('userId', '==', fixtureIds.otherLearnerId).get()),
    assertFails(db.collection('attempts').where('userId', '==', fixtureIds.otherLearnerId).get()),
    assertFails(db.collection('userBadges').where('userId', '==', fixtureIds.otherLearnerId).get()),
  ]);
});

test('a learner cannot read another user\'s progress or attempts', async () => {
  const { learnerId, otherLearnerId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(getDoc(doc(db, 'progress', `${otherLearnerId}_phone`)));
  const ownAttempt = await assertSucceeds(getDoc(doc(db, 'attempts', `attempt-${suffix}`)));
  assert.equal(ownAttempt.data().userId, learnerId);

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'attempts', `other-attempt-${suffix}`), {
      userId: otherLearnerId, activityId: 'fictional', score: 0, totalQuestions: 1,
    });
  });
  await assertFails(getDoc(doc(db, 'attempts', `other-attempt-${suffix}`)));
});

test('a client cannot modify totalPoints', async () => {
  const { learnerId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(updateDoc(doc(db, 'users', learnerId), { totalPoints: 999 }));
});

test('a client cannot create or modify attempts', async () => {
  const { learnerId, activityId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(setDoc(doc(db, 'attempts', `client-attempt-${suffix}`), {
    userId: learnerId, activityId, score: 1, totalQuestions: 1, pointsAwarded: 999,
  }));
  await assertFails(updateDoc(doc(db, 'attempts', `attempt-${suffix}`), { pointsAwarded: 999 }));
});

test('a client cannot create or modify progress', async () => {
  const { learnerId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(setDoc(doc(db, 'progress', `${learnerId}_shopping`), {
    userId: learnerId, topicId: 'shopping', currentLevel: 'advanced', completedActivityIds: ['claimed'],
  }));
  await assertFails(updateDoc(doc(db, 'progress', `${learnerId}_phone`), {
    completedActivityIds: ['claimed'],
  }));
});

test('a client cannot read or write questionAnswers', async () => {
  const { learnerId, questionId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(getDoc(doc(db, 'questionAnswers', questionId)));
  await assertFails(setDoc(doc(db, 'questionAnswers', `client-answer-${suffix}`), { correctOptionId: 'a' }));
  await assertFails(updateDoc(doc(db, 'questionAnswers', questionId), { correctOptionId: 'forged' }));
});

test('a client cannot create or modify earned badges', async () => {
  const { learnerId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(setDoc(doc(db, 'userBadges', `${learnerId}_client-badge-${suffix}`), {
    userId: learnerId, badgeId: 'client-badge',
  }));
  await assertFails(updateDoc(doc(db, 'userBadges', `${learnerId}_topic-${suffix}`), {
    badgeId: 'forged-badge',
  }));
});

test('a learner cannot access backend answer-check rate-limit records', async () => {
  const db = testEnv.authenticatedContext(fixtureIds.learnerId).firestore();
  await assertFails(getDoc(doc(db, 'answerCheckWindows', fixtureIds.learnerId)));
  await assertFails(setDoc(doc(db, 'answerCheckWindows', fixtureIds.learnerId), { count: 999 }));
});

test('a learner cannot read or write private attempt replay details', async () => {
  const db = testEnv.authenticatedContext(fixtureIds.learnerId).firestore();
  await assertFails(getDoc(doc(db, 'attemptDetails', `attempt-${suffix}`)));
  await assertFails(setDoc(doc(db, 'attemptDetails', `forged-${suffix}`), { answerResults: [] }));
});

test('learners can read active topics and published activity content', async () => {
  const { learnerId, activityId, questionId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertSucceeds(getDoc(doc(db, 'topics', `topic-${suffix}`)));
  await assertSucceeds(getDoc(doc(db, 'activities', activityId)));
  await assertSucceeds(getDoc(doc(db, 'questions', questionId)));
});

test('learners cannot read drafts or publish content from a client', async () => {
  const { learnerId, draftActivityId, draftQuestionId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(getDoc(doc(db, 'activities', draftActivityId)));
  await assertFails(getDoc(doc(db, 'questions', draftQuestionId)));
  await assertFails(updateDoc(doc(db, 'activities', draftActivityId), { status: 'published' }));
  await assertFails(setDoc(doc(db, 'activities', `client-published-${suffix}`), { status: 'published' }));

  // The published question does not expose its restricted answer key either.
  const publishedQuestion = await assertSucceeds(getDoc(doc(db, 'questions', fixtureIds.questionId)));
  assert.equal(Object.hasOwn(publishedQuestion.data(), 'correctOptionId'), false);
});

test('an admin claim grants no client-side generation, publishing or answer-key access', async () => {
  const { draftActivityId, draftQuestionId, questionId } = fixtureIds;
  const db = testEnv.authenticatedContext(`admin-${suffix}`, { admin: true }).firestore();

  // Generation, publishing and set management happen only in trusted backend code, never a browser.
  await assertFails(getDoc(doc(db, 'activities', draftActivityId)));
  await assertFails(getDoc(doc(db, 'questions', draftQuestionId)));
  await assertFails(updateDoc(doc(db, 'activities', draftActivityId), { status: 'published' }));
  await assertFails(setDoc(doc(db, 'activities', `admin-published-${suffix}`), { status: 'published' }));
  await assertFails(updateDoc(doc(db, 'topics', `topic-${suffix}`), { requiredActivityIds: [draftActivityId] }));
  await assertFails(getDoc(doc(db, 'questionAnswers', questionId)));
  await assertFails(setDoc(doc(db, 'questionGenerationLimits', `admin-${suffix}`), { timestamps: [] }));
});

test('generation status, errors and admin logs are hidden from every client', async () => {
  for (const db of [
    testEnv.authenticatedContext(fixtureIds.learnerId).firestore(),
    testEnv.authenticatedContext(`admin-${suffix}`, { admin: true }).firestore(),
  ]) {
    await assertFails(getDoc(doc(db, 'questionSetJobs', 'ai-phone-easy-v1')));
    await assertFails(setDoc(doc(db, 'questionSetJobs', 'ai-phone-easy-v1'), { state: 'published' }));
    await assertFails(getDoc(doc(db, 'questionSetAdminLog', `log-${suffix}`)));
    await assertFails(setDoc(doc(db, 'questionSetAdminLog', `log-${suffix}`), { action: 'forged' }));
  }
});

test('learners cannot read key-bearing questions or list the questions collection', async () => {
  const { learnerId, activityId, keyBearingQuestionId } = fixtureIds;
  const db = testEnv.authenticatedContext(learnerId).firestore();

  await assertFails(getDoc(doc(db, 'questions', keyBearingQuestionId)));
  await assertFails(db.collection('questions').where('activityId', '==', activityId).get());
  await assertFails(
    db.collection('questions')
      .where('activityId', '==', activityId)
      .where('prompt', '==', 'Fictional test question?')
      .get(),
  );
  await assertFails(
    db.collection('questions')
      .where('activityId', '==', activityId)
      .where('correctOptionId', '==', 'a')
      .get(),
  );
});

test('learners can read only their own redeemed rewards and can never grant, spend or equip rewards from the client', async () => {
  const { learnerId, otherLearnerId } = fixtureIds;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'userRewards', `${learnerId}_avatar-kopi`), { userId: learnerId, rewardId: 'avatar-kopi', type: 'avatar', cost: 50 });
    await setDoc(doc(context.firestore(), 'userRewards', `${otherLearnerId}_avatar-kopi`), { userId: otherLearnerId, rewardId: 'avatar-kopi', type: 'avatar', cost: 50 });
  });
  const db = testEnv.authenticatedContext(learnerId).firestore();
  await assertSucceeds(getDoc(doc(db, 'userRewards', `${learnerId}_avatar-kopi`)));
  await assertSucceeds(db.collection('userRewards').where('userId', '==', learnerId).get());
  await assertFails(getDoc(doc(db, 'userRewards', `${otherLearnerId}_avatar-kopi`)));
  await assertFails(db.collection('userRewards').where('userId', '==', otherLearnerId).get());
  await assertFails(setDoc(doc(db, 'userRewards', `${learnerId}_certificate-scam-smart`), { userId: learnerId, rewardId: 'certificate-scam-smart', type: 'certificate', cost: 0 }));
  await assertFails(updateDoc(doc(db, 'userRewards', `${learnerId}_avatar-kopi`), { cost: 0 }));
  await assertFails(updateDoc(doc(db, 'users', learnerId), { pointsSpent: 0 }));
  await assertFails(updateDoc(doc(db, 'users', learnerId), { 'equipped.avatar': 'avatar-kopi' }));
});
