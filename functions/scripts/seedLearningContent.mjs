import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const DEMO_PROJECT_ID = 'demo-shieldupbuddy';
const LOCAL_FIRESTORE_PORT = process.env.FIRESTORE_EMULATOR_PORT ?? '8080';
const LOCAL_FIRESTORE_HOST = new RegExp(`^(127\\.0\\.0\\.1|localhost|\\[::1\\]):${LOCAL_FIRESTORE_PORT}$`);
const folder = new URL('.', import.meta.url);
const content = JSON.parse(await readFile(new URL('./learningContent.json', folder), 'utf8'));
const answerKeys = JSON.parse(await readFile(new URL('./questionAnswers.json', folder), 'utf8'));
const args = new Set(process.argv.slice(2));
const projectIndex = process.argv.indexOf('--project-id');
const requestedProjectId = projectIndex >= 0 ? process.argv[projectIndex + 1] : undefined;
const apply = args.has('--apply');

function validateContent() {
  const expectedTopicIds = ['phone', 'phishing', 'shopping', 'relationship', 'investment', 'family', 'passwords'];
  if (!Array.isArray(content.topics) || content.topics.length !== expectedTopicIds.length) {
    throw new Error('Learning content must define exactly seven topics.');
  }
  const topicIds = content.topics.map((topic) => topic.id);
  if (new Set(topicIds).size !== topicIds.length || expectedTopicIds.some((id) => !topicIds.includes(id))) {
    throw new Error('Learning content topic IDs must match the seven required topics exactly.');
  }

  const activityIds = new Set();
  const questionIds = [];
  let activityCount = 0;
  for (const topic of content.topics) {
    if (!Array.isArray(topic.activities) || topic.activities.length < 1) {
      throw new Error(`Topic ${topic.id} must contain at least one activity.`);
    }
    for (const activity of topic.activities) {
      activityCount += 1;
      if (activityIds.has(activity.id)) throw new Error(`Duplicate activity ID: ${activity.id}.`);
      activityIds.add(activity.id);
      if (!Array.isArray(activity.questions) || !Array.isArray(activity.questionIds)) {
        throw new Error(`Activity ${activity.id} must contain questions and questionIds.`);
      }
      const idsFromQuestions = activity.questions.map((question) => question.id);
      if (JSON.stringify(idsFromQuestions) !== JSON.stringify(activity.questionIds)) {
        throw new Error(`Question IDs for ${activity.id} must match its question list in order.`);
      }
      for (const question of activity.questions) {
        if (questionIds.includes(question.id)) throw new Error(`Duplicate question ID: ${question.id}.`);
        questionIds.push(question.id);
        const optionIds = question.options?.map((option) => option.id) ?? [];
        if (optionIds.length < 2 || new Set(optionIds).size !== optionIds.length) {
          throw new Error(`Question ${question.id} must have at least two unique options.`);
        }
        if (typeof question.prompt !== 'string' || typeof question.explanation !== 'string') {
          throw new Error(`Question ${question.id} is missing learner-facing text.`);
        }
      }
    }
  }
  if (activityCount !== 7) throw new Error(`Expected seven activities, found ${activityCount}.`);
  if (questionIds.length !== 21) throw new Error(`Expected 21 questions, found ${questionIds.length}.`);
  const sortedQuestionIds = [...questionIds].sort();
  if (JSON.stringify(sortedQuestionIds) !== JSON.stringify(Object.keys(answerKeys).sort())) {
    throw new Error('The restricted answer key list must match the content question IDs exactly.');
  }
  for (const topic of content.topics) {
    for (const activity of topic.activities) {
      for (const question of activity.questions) {
        const optionIds = question.options.map((option) => option.id);
        if (!optionIds.includes(answerKeys[question.id])) {
          throw new Error(`Answer key for ${question.id} does not match one of its options.`);
        }
      }
    }
  }
}

function requireLocalEmulator() {
  if (requestedProjectId !== DEMO_PROJECT_ID) {
    throw new Error(`Refusing to seed. Use --project-id ${DEMO_PROJECT_ID}; no other Firebase project is allowed.`);
  }
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (!LOCAL_FIRESTORE_HOST.test(emulatorHost ?? '')) {
    throw new Error(`Refusing to seed: FIRESTORE_EMULATOR_HOST must point to the local Firestore emulator on port ${LOCAL_FIRESTORE_PORT}.`);
  }
  const configuredProject = process.env.GCLOUD_PROJECT;
  if (configuredProject !== DEMO_PROJECT_ID) {
    throw new Error(`Refusing to seed project ${configuredProject ?? '(unset)'}; expected ${DEMO_PROJECT_ID}.`);
  }
  let firebaseConfigProject;
  try {
    firebaseConfigProject = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}').projectId;
  } catch {
    throw new Error('Firebase emulator configuration is invalid.');
  }
  if (firebaseConfigProject !== DEMO_PROJECT_ID) {
    throw new Error(`Refusing to seed Firebase configuration ${firebaseConfigProject ?? '(unset)'}; expected ${DEMO_PROJECT_ID}.`);
  }
}

validateContent();
const activities = content.topics.flatMap((topic, topicIndex) =>
  topic.activities.map((activity) => ({ topic, topicIndex, activity })),
);
const questions = activities.flatMap(({ activity }) => activity.questions.map((question, questionIndex) => ({ activity, question, questionIndex })));

if (!apply) {
  console.log(`Dry run only. Validated ${content.topics.length} topics, ${activities.length} activities, ${questions.length} learner questions, ${questions.length} restricted answer keys, and 8 badge definitions.`);
  console.log('All seven activities will be published in the local emulator when applied. No Firestore writes were made.');
  console.log('To apply, start the local app and run `npm run seed:content:local` from the ShieldUpBuddy project folder.');
  process.exit(0);
}

requireLocalEmulator();
const app = initializeApp({ projectId: DEMO_PROJECT_ID }, 'shieldupbuddy-content-seed-local');
const db = getFirestore(app);
try {
  const existingActivitySnapshots = await Promise.all(
    activities.map(({ activity }) => db.collection('activities').doc(activity.id).get()),
  );
  const batch = db.batch();

  for (const [topicIndex, topic] of content.topics.entries()) {
    const requiredActivityIds = topic.activities.map((activity) => activity.id);
    batch.set(db.collection('topics').doc(topic.id), {
      title: topic.title,
      description: topic.description,
      order: topicIndex + 1,
      active: true,
      learningObjectives: topic.learningObjectives,
      educationalContent: topic.educationalContent,
      keyTakeaways: topic.keyTakeaways,
      requiredActivityIds,
    }, { merge: true });
  }

  for (const [{ topic, topicIndex, activity }, existingSnapshot] of activities.map((entry, index) => [entry, existingActivitySnapshots[index]])) {
    const existing = existingSnapshot.data() ?? {};
    batch.set(db.collection('activities').doc(activity.id), {
      topicId: topic.id,
      type: activity.type,
      difficulty: activity.difficulty,
      title: activity.title,
      // Local prototype content is always available for demonstration.
      status: 'published',
      ...(existing.reviewedAt !== undefined ? { reviewedAt: existing.reviewedAt } : {}),
      source: 'local-demo-published',
      scenario: activity.scenario,
      questionIds: activity.questionIds,
      order: topicIndex + 1,
    }, { merge: true });
  }

  for (const { activity, question, questionIndex } of questions) {
    batch.set(db.collection('questions').doc(question.id), {
      activityId: activity.id,
      prompt: question.prompt,
      scenario: question.scenario ?? activity.scenario,
      options: question.options,
      explanation: question.explanation,
      order: questionIndex + 1,
    });
    batch.set(db.collection('questionAnswers').doc(question.id), {
      correctOptionId: answerKeys[question.id],
    }, { merge: true });
  }

  for (const topic of content.topics) {
    batch.set(db.collection('badges').doc(`topic-${topic.id}`), {
      title: `${topic.title} Learner`,
      description: `Completed all required activities in ${topic.title}.`,
      criterionType: 'topic_complete',
      criterionValue: topic.id,
    }, { merge: true });
  }
  batch.set(db.collection('badges').doc('all-topics'), {
    title: 'ShieldUpBuddy Champion',
    description: 'Completed all seven cybersecurity learning topics.',
    criterionType: 'all_topics_complete',
    criterionValue: 7,
  }, { merge: true });

  await batch.commit();
  console.log(`Seeded ${content.topics.length} topics, ${activities.length} activities, ${questions.length} questions, ${questions.length} restricted answer keys, and 8 badges into local project ${DEMO_PROJECT_ID}.`);
  console.log('Existing account, profile, progress, attempts, and earned badge documents were not changed. All seven local activities were published.');
} finally {
  await app.delete();
}
