import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const DEMO_PROJECT_ID = 'demo-shieldupbuddy';
const TARGET_ACTIVITY_ID = 'phone-call-quiz';
const LOCAL_FIRESTORE_PORT = process.env.FIRESTORE_EMULATOR_PORT ?? '8080';
const LOCAL_FIRESTORE_HOST = new RegExp(`^(127\\.0\\.0\\.1|localhost|\\[::1\\]):${LOCAL_FIRESTORE_PORT}$`);
const folder = new URL('.', import.meta.url);
const content = JSON.parse(await readFile(new URL('./learningContent.json', folder), 'utf8'));
const answerKeys = JSON.parse(await readFile(new URL('./questionAnswers.json', folder), 'utf8'));

function requireLocalEmulator() {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  const configuredProject = process.env.GCLOUD_PROJECT;
  let firebaseConfigProject;

  try {
    firebaseConfigProject = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}').projectId;
  } catch {
    throw new Error('Firebase emulator configuration is invalid.');
  }

  if (!LOCAL_FIRESTORE_HOST.test(emulatorHost ?? '')) {
    throw new Error('Refusing to seed: FIRESTORE_EMULATOR_HOST must point to the local Firestore emulator on port 8080.');
  }
  if (configuredProject && configuredProject !== DEMO_PROJECT_ID) {
    throw new Error(`Refusing to seed project ${configuredProject}; expected ${DEMO_PROJECT_ID}.`);
  }
  if (firebaseConfigProject && firebaseConfigProject !== DEMO_PROJECT_ID) {
    throw new Error(`Refusing to seed Firebase project ${firebaseConfigProject}; expected ${DEMO_PROJECT_ID}.`);
  }
  if (!configuredProject && !firebaseConfigProject) {
    throw new Error('Refusing to seed: the Firebase CLI did not provide the demo project ID.');
  }
}

requireLocalEmulator();

const matches = content.topics.flatMap((topic, topicIndex) =>
  topic.activities
    .filter((activity) => activity.id === TARGET_ACTIVITY_ID)
    .map((activity) => ({ topic, topicIndex, activity })),
);

if (matches.length !== 1) {
  throw new Error(`Expected exactly one ${TARGET_ACTIVITY_ID} activity in learningContent.json.`);
}

const { topic, topicIndex, activity } = matches[0];
const questionIds = activity.questions.map((question) => question.id);
if (
  questionIds.length !== activity.questionIds.length ||
  questionIds.some((questionId) => !activity.questionIds.includes(questionId))
) {
  throw new Error(`Question IDs for ${TARGET_ACTIVITY_ID} do not match its question list.`);
}

for (const question of activity.questions) {
  const optionIds = question.options.map((option) => option.id);
  if (!answerKeys[question.id] || !optionIds.includes(answerKeys[question.id])) {
    throw new Error(`Answer key for ${question.id} does not match one of its options.`);
  }
}

const app = initializeApp({ projectId: DEMO_PROJECT_ID }, 'shieldupbuddy-reviewed-local-activity');
const db = getFirestore(app);
const batch = db.batch();

batch.create(db.collection('topics').doc(topic.id), {
  title: topic.title,
  description: topic.description,
  order: topicIndex + 1,
  active: true,
  learningObjectives: topic.learningObjectives,
  educationalContent: topic.educationalContent,
  keyTakeaways: topic.keyTakeaways,
  requiredActivityIds: [activity.id],
});

batch.create(db.collection('activities').doc(activity.id), {
  topicId: topic.id,
  type: activity.type,
  difficulty: activity.difficulty,
  title: activity.title,
  status: 'published',
  source: 'stage-5.4.2-reviewed-local',
  reviewedAt: FieldValue.serverTimestamp(),
  scenario: activity.scenario,
  questionIds: activity.questionIds,
  order: topicIndex + 1,
});

batch.create(db.collection('badges').doc(`topic-${topic.id}`), {
  title: `${topic.title} Learner`,
  description: `Completed all required activities in ${topic.title}.`,
  criterionType: 'topic_complete',
  criterionValue: topic.id,
});

for (const [questionIndex, question] of activity.questions.entries()) {
  batch.create(db.collection('questions').doc(question.id), {
    activityId: activity.id,
    prompt: question.prompt,
    scenario: question.scenario ?? activity.scenario,
    options: question.options,
    explanation: question.explanation,
    order: questionIndex + 1,
  });
  batch.create(db.collection('questionAnswers').doc(question.id), {
    correctOptionId: answerKeys[question.id],
  });
}

await batch.commit();
console.log(`Seeded one reviewed activity (${activity.id}) to the local ${DEMO_PROJECT_ID} Firestore emulator.`);
console.log(`Created one topic, one published activity, ${questionIds.length} learner questions, and ${questionIds.length} restricted answer keys.`);
