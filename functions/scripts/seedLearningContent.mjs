import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const folder = new URL('.', import.meta.url);
const content = JSON.parse(await readFile(new URL('./learningContent.json', folder), 'utf8'));
const answerKeys = JSON.parse(await readFile(new URL('./questionAnswers.json', folder), 'utf8'));
const args = new Set(process.argv.slice(2));
const projectIndex = process.argv.indexOf('--project-id');
const projectId = projectIndex >= 0 ? process.argv[projectIndex + 1] : undefined;
const apply = args.has('--apply');

const activities = content.topics.flatMap((topic) => topic.activities.map((item) => ({ topic, item })));
const questions = activities.flatMap(({ item }) => item.questions.map((question) => ({ item, question })));
const expectedQuestionIds = questions.map(({ question }) => question.id).sort();
const keyQuestionIds = Object.keys(answerKeys).sort();

if (JSON.stringify(expectedQuestionIds) !== JSON.stringify(keyQuestionIds)) {
  throw new Error('The restricted answer key list does not exactly match the content questions.');
}

if (!apply) {
  console.log(`Dry run only. Would create ${content.topics.length} topics, ${activities.length} activities, ${questions.length} learner questions, ${keyQuestionIds.length} restricted answer keys, and 8 badge definitions.`);
  console.log('Activity statuses will be preserved as available; nothing will be published.');
  console.log('Use --apply --project-id <project-id> only after reviewing the target project and content.');
  process.exit(0);
}

if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
  throw new Error('Provide a valid explicit target using --project-id <project-id>.');
}

const app = initializeApp({ projectId }, `shieldupbuddy-content-seed-${projectId}`);
const db = getFirestore(app);
const batch = db.batch();

for (const [topicIndex, topic] of content.topics.entries()) {
  const requiredActivityIds = topic.activities.map((item) => item.id);
  batch.create(db.collection('topics').doc(topic.id), {
    title: topic.title,
    description: topic.description,
    order: topicIndex + 1,
    active: true,
    learningObjectives: topic.learningObjectives,
    educationalContent: topic.educationalContent,
    keyTakeaways: topic.keyTakeaways,
    requiredActivityIds,
  });

  for (const item of topic.activities) {
    batch.create(db.collection('activities').doc(item.id), {
      topicId: topic.id,
      type: item.type,
      difficulty: item.difficulty,
      title: item.title,
      status: item.status,
      source: 'review-required-sample',
      reviewedAt: null,
      scenario: item.scenario,
      questionIds: item.questionIds,
      order: topicIndex + 1,
    });

    for (const [questionIndex, question] of item.questions.entries()) {
      const optionIds = question.options.map((option) => option.id);
      if (!optionIds.includes(answerKeys[question.id])) {
        throw new Error(`Answer key for ${question.id} does not match one of its options.`);
      }
      batch.create(db.collection('questions').doc(question.id), {
        activityId: item.id,
        prompt: question.prompt,
        scenario: question.scenario ?? item.scenario,
        options: question.options,
        explanation: question.explanation,
        order: questionIndex + 1,
      });
      batch.create(db.collection('questionAnswers').doc(question.id), {
        correctOptionId: answerKeys[question.id],
      });
    }
  }
}

for (const topic of content.topics) {
  batch.create(db.collection('badges').doc(`topic-${topic.id}`), {
    title: `${topic.title} Learner`,
    description: `Completed all required activities in ${topic.title}.`,
    criterionType: 'topic_complete',
    criterionValue: topic.id,
  });
}
batch.create(db.collection('badges').doc('all-topics'), {
  title: 'ShieldUpBuddy Champion',
  description: 'Completed all seven cybersecurity learning topics.',
  criterionType: 'all_topics_complete',
  criterionValue: 7,
});

await batch.commit();
console.log(`Created reviewed-content candidates in project ${projectId}. Activity status was preserved as available; nothing was published.`);
