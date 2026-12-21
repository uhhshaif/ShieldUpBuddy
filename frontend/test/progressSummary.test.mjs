import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVELS, attemptSize, suggestNextLevel } from '../src/data/progressSummary.js';

const topic = (topicId, states) => ({
  topicId,
  title: topicId,
  levels: LEVELS.map((difficulty, index) => ({
    difficulty,
    available: states[index] !== 'soon',
    completed: states[index] === 'done',
  })),
});

test('suggests the first level for a new learner', () => {
  assert.deepEqual(suggestNextLevel([topic('phone', ['new', 'new', 'new']), topic('phishing', ['new', 'new', 'new'])]),
    { topicId: 'phone', topicTitle: 'phone', difficulty: 'easy', inProgress: false });
});

test('carries on in a started topic before opening a new one', () => {
  const next = suggestNextLevel([topic('phone', ['new', 'new', 'new']), topic('phishing', ['done', 'new', 'new'])]);
  assert.deepEqual(next, { topicId: 'phishing', topicTitle: 'phishing', difficulty: 'medium', inProgress: true });
});

test('skips levels that are not available yet and finished topics', () => {
  const next = suggestNextLevel([topic('phone', ['done', 'done', 'done']), topic('phishing', ['soon', 'new', 'soon'])]);
  assert.deepEqual(next, { topicId: 'phishing', topicTitle: 'phishing', difficulty: 'medium', inProgress: false });
});

test('returns null when every available level is complete', () => {
  assert.equal(suggestNextLevel([topic('phone', ['done', 'done', 'soon']), topic('phishing', ['done', 'soon', 'soon'])]), null);
});

test('badge catalog lists every badge in topic order with progress toward locked ones', async () => {
  const { buildBadgeCatalog } = await import('../src/data/progressSummary.js');
  const topics = [topic('phone', ['done', 'done', 'done']), topic('phishing', ['done', 'new', 'soon'])];
  topics[0].complete = true;
  topics[1].complete = false;
  const definitions = [
    { id: 'all-topics', criterionType: 'all_topics_complete', criterionValue: 7 },
    { id: 'topic-phishing', criterionType: 'topic_complete', criterionValue: 'phishing' },
    { id: 'topic-phone', criterionType: 'topic_complete', criterionValue: 'phone' },
  ];
  const catalog = buildBadgeCatalog(definitions, new Map([['topic-phone', 1_800_000_000_000]]), topics);
  assert.deepEqual(catalog.map((badge) => badge.id), ['topic-phone', 'topic-phishing', 'all-topics']);
  assert.equal(catalog[0].earned, true);
  assert.equal(catalog[0].earnedAt, 1_800_000_000_000);
  assert.deepEqual(catalog[1].progress, { done: 1, total: 2, unit: 'levels', topicId: 'phishing' });
  assert.equal(catalog[1].earned, false);
  assert.deepEqual(catalog[2].progress, { done: 1, total: 2, unit: 'topics', topicId: null });
});

test('the client pass mark matches the backend: 60%, so 3 of 5 and 2 of 3', async () => {
  const { passMark } = await import('../src/data/progressSummary.js');
  assert.deepEqual([passMark(5), passMark(3), passMark(10), passMark(1)], [3, 2, 6, 1]);
});

test('results wording explains pass, fail and the beat-your-best target', async () => {
  const { describeAttempt } = await import('../src/data/progressSummary.js');
  const firstPass = describeAttempt({ score: 4, totalQuestions: 5, passed: true, passMark: 3, firstCompletion: true, previousBestScore: 2 });
  assert.equal(firstPass.headline, 'Level passed!');
  assert.match(firstPass.bestNote, /New best score! Your previous best was 2 of 5/);
  const fail = describeAttempt({ score: 2, totalQuestions: 5, passed: false, passMark: 3, firstCompletion: false, previousBestScore: 0 });
  assert.equal(fail.headline, 'Almost there');
  assert.match(fail.message, /You need 3 of 5 to pass/);
  assert.equal(fail.bestNote, null, 'no comparison on a first try');
  const matched = describeAttempt({ score: 4, totalQuestions: 5, passed: true, firstCompletion: false, previousBestScore: 4 });
  assert.match(matched.bestNote, /matched your best of 4 of 5/);
  const lower = describeAttempt({ score: 1, totalQuestions: 5, passed: false, firstCompletion: false, previousBestScore: 4 });
  assert.match(lower.bestNote, /best is still 4 of 5/);
  const replay = describeAttempt({ score: 3, totalQuestions: 5, replayed: true, previousBestScore: null });
  assert.match(replay.bestNote, /already saved/);
});

test('attempt size: five from a 15-question bank; older sets without questionsPerAttempt use every question', () => {
  const bank = Array.from({ length: 15 }, (_, index) => `q${index}`);
  assert.equal(attemptSize({ questionIds: bank, questionsPerAttempt: 5 }), 5);
  assert.equal(attemptSize({ questionIds: bank.slice(0, 3) }), 3);
  assert.equal(attemptSize({ questionIds: bank.slice(0, 3), questionsPerAttempt: 5 }), 3);
  assert.equal(attemptSize(undefined), 0);
});

test('points to spend are points earned minus points redeemed, never below zero', async () => {
  const { spendableBalance, REWARDS } = await import('../src/data/rewardsCatalog.js');
  assert.equal(spendableBalance(640, 200), 440);
  assert.equal(spendableBalance(640, undefined), 640);
  assert.equal(spendableBalance(100, 150), 0);
  assert.equal(spendableBalance(undefined, undefined), 0);
  assert.equal(new Set(REWARDS.map((item) => item.id)).size, REWARDS.length, 'reward IDs are unique');
});
