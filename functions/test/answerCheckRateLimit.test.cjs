const test = require('node:test');
const assert = require('node:assert/strict');
const { consumeAnswerCheck, ANSWER_CHECK_LIMIT, ANSWER_CHECK_WINDOW_MS } = require('../lib/answerCheckRateLimit.js');

test('sliding window allows the first 30 requests and rejects the 31st', () => {
  let timestamps = [];
  for (let index = 0; index < ANSWER_CHECK_LIMIT; index += 1) {
    const result = consumeAnswerCheck(timestamps, 10_000 + index);
    assert.equal(result.allowed, true);
    timestamps = result.timestamps;
  }
  const rejected = consumeAnswerCheck(timestamps, 10_100);
  assert.equal(rejected.allowed, false);
  assert.equal(rejected.timestamps.length, ANSWER_CHECK_LIMIT);
});

test('expired requests leave the sliding window individually', () => {
  const timestamps = Array.from({ length: ANSWER_CHECK_LIMIT }, (_, index) => index * 1000);
  const oneExpired = consumeAnswerCheck(timestamps, ANSWER_CHECK_WINDOW_MS);
  assert.equal(oneExpired.allowed, true);
  assert.equal(oneExpired.timestamps.length, ANSWER_CHECK_LIMIT);
  assert.equal(oneExpired.timestamps.at(-1), ANSWER_CHECK_WINDOW_MS);
});

test('rejects malformed rate-limit timestamps', () => {
  assert.throws(() => consumeAnswerCheck([NaN], 1000), TypeError);
});
