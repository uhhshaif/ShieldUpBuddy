const test = require('node:test');
const assert = require('node:assert/strict');
const {
  GENERATION_LIMIT, GENERATION_WINDOW_MS, generationLimit, getRecentGenerationTimestamps, getRemainingGenerationRequests, getNextGenerationSlotAt,
} = require('../lib/questionGenerationLimit.js');

test('generation quota keeps the existing three-per-hour limit', () => {
  assert.equal(GENERATION_LIMIT, 3);
  assert.equal(GENERATION_WINDOW_MS, 60 * 60 * 1000);
  const now = 1_800_000_000_000;
  const active = [now - 1, now - 30_000, now - GENERATION_WINDOW_MS + 1];
  assert.deepEqual(getRecentGenerationTimestamps(active, now), active);
  assert.equal(getRemainingGenerationRequests(active, now), 0);
});

test('generation quota releases expired and malformed timestamps', () => {
  const now = 1_800_000_000_000;
  const active = [now - 1, now - GENERATION_WINDOW_MS, 'bad', Number.NaN, null];
  assert.deepEqual(getRecentGenerationTimestamps(active, now), [now - 1]);
  assert.equal(getRemainingGenerationRequests(active, now), 2);
  assert.equal(getRemainingGenerationRequests(undefined, now), 3);
});

test('the next free slot is when the oldest of the last three requests leaves the window', () => {
  const now = 1_800_000_000_000;
  assert.equal(getNextGenerationSlotAt([now - 10, now - 20], now), null);
  assert.equal(getNextGenerationSlotAt([now - 10, now - 30_000, now - 20], now), now - 30_000 + GENERATION_WINDOW_MS);
});

test('a local backend setting may raise the hourly limit up to 20; anything invalid keeps the default of 3', () => {
  assert.equal(generationLimit({}), 3);
  assert.equal(generationLimit({ QUESTION_GENERATION_LIMIT: '10' }), 10);
  assert.equal(generationLimit({ QUESTION_GENERATION_LIMIT: '20' }), 20);
  for (const bad of ['0', '-1', '21', '2.5', 'ten', '']) assert.equal(generationLimit({ QUESTION_GENERATION_LIMIT: bad }), 3, bad);
});
