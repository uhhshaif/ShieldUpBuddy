const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateGeneratedQuestions, validateGeneratedText, generateQuestions, verifyQuestions, evaluateVerification,
  buildGenerationPrompt, QuestionGenerationError, QUESTIONS_PER_SET, VERIFICATION_CRITERIA,
} = require('../lib/questionGeneration.js');
const { validateGenerationRequest, InvalidGenerationRequest } = require('../lib/generationRequest.js');
const { mockQuestionSet, mockVerdict, mockProvider } = require('./fixtures/mockGemini.cjs');

const input = {
  topicId: 'phone', topicName: 'Phone Call and Impersonation Scams', difficulty: 'easy', questionCount: QUESTIONS_PER_SET,
  learningObjectives: ['Keep codes private'], learningGuide: ['Pause when a caller creates pressure: a demand to act at once is a warning sign.'],
};
const validSet = () => mockQuestionSet('phone', 'easy');
const withQuestion = (index, changes) => {
  const set = validSet();
  set.questions[index] = { ...set.questions[index], ...changes };
  return set;
};
const rejects = (set) => assert.throws(() => validateGeneratedQuestions(set, input), QuestionGenerationError);

test('every set has exactly five questions', () => {
  assert.equal(QUESTIONS_PER_SET, 5);
  assert.equal(validateGeneratedQuestions(validSet(), input).length, 5);
  for (const count of [4, 6]) rejects(mockQuestionSet('phone', 'easy', { count }));
});

test('rejects invalid JSON, mismatched topic or difficulty and malformed questions', () => {
  assert.throws(() => validateGeneratedText('{not json', input), QuestionGenerationError);
  rejects({ ...validSet(), topicId: 'phishing' });
  rejects({ ...validSet(), difficulty: 'hard' });
  rejects(withQuestion(2, { topicId: 'phishing' }));
  rejects(withQuestion(2, { difficulty: 'hard' }));
  rejects(withQuestion(1, { id: 'mock-1' }));
});

test('requires exactly four distinct options and a valid correct answer', () => {
  const set = validSet();
  rejects(withQuestion(0, { options: set.questions[0].options.slice(0, 3) }));
  rejects(withQuestion(0, { options: [...set.questions[0].options, { id: 'extra', text: 'Extra option' }] }));
  const duplicateText = set.questions[0].options.map((option) => ({ ...option }));
  duplicateText[3].text = ` ${duplicateText[0].text.toUpperCase()} `;
  rejects(withQuestion(0, { options: duplicateText }));
  const duplicateId = set.questions[0].options.map((option) => ({ ...option }));
  duplicateId[1].id = duplicateId[0].id;
  rejects(withQuestion(0, { options: duplicateId }));
  rejects(withQuestion(0, { correctOptionId: 'missing' }));
  rejects(withQuestion(0, { correctOptionId: '' }));
  rejects(withQuestion(0, { prompt: ' ' }));
  rejects(withQuestion(0, { explanation: '' }));
});

test('the generation prompt is grounded in the learning guide, vetted guidance and difficulty rubric', () => {
  const prompt = buildGenerationPrompt({ ...input, difficulty: 'hard' });
  assert.match(prompt, /Create exactly 5 original multiple-choice questions for elderly Malaysian learners/);
  assert.match(prompt, /Difficulty: hard/);
  assert.match(prompt, /Hard: realistic situations/);
  assert.match(prompt, /Pause when a caller creates pressure/);
  assert.match(prompt, /National Scam Response Centre \(NSRC\) on 997/);
  assert.match(prompt, /Never present any of these as the safe action/);
  assert.match(prompt, /Never include web links, email addresses, real phone numbers/);
  assert.match(prompt, /Short sentences of no more than 20 words/);
});

test('accepts valid topic and difficulty requests, with explicit optional regenerate and extend flags', () => {
  assert.deepEqual(validateGenerationRequest({ topicId: 'phone', difficulty: 'hard' }, 5), { topicId: 'phone', difficulty: 'hard', regenerate: false, extend: false });
  assert.deepEqual(validateGenerationRequest({ topicId: 'family', difficulty: 'easy', regenerate: true }, 5), { topicId: 'family', difficulty: 'easy', regenerate: true, extend: false });
});

test('rejects invalid topic, difficulty, flags and unexpected request fields', () => {
  for (const request of [
    { topicId: 'unknown-topic', difficulty: 'easy' }, { topicId: 'phone', difficulty: 'adaptive' },
    { topicId: 'phone', difficulty: 'easy', count: 99 }, { topicId: 'phone', difficulty: 'easy', regenerate: 'yes' },
  ]) assert.throws(() => validateGenerationRequest(request, 5), InvalidGenerationRequest);
});

test('generates with a mocked provider (no network) and maps provider failures to safe errors', async () => {
  const { provider, calls } = mockProvider();
  const questions = await generateQuestions(input, '', provider);
  assert.equal(questions.length, 5);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, 'generate');
  await assert.rejects(generateQuestions(input, '', mockProvider({ rawGeneration: '{bad json' }).provider), (error) => error.code === 'invalid-output');
  await assert.rejects(generateQuestions(input, '', mockProvider({ generationError: Object.assign(new Error('busy'), { status: 429 }) }).provider), (error) => error.code === 'rate-limit');
  await assert.rejects(generateQuestions(input, '', mockProvider({ generationError: new Error('private provider detail') }).provider), (error) => error.code === 'provider-error');
});

test('the checker request includes the marked answer and uses temperature 0', async () => {
  const { provider, calls } = mockProvider();
  const questions = await generateQuestions(input, '', provider);
  const verdict = await verifyQuestions(input, questions, '', provider);
  assert.equal(verdict.passed, true);
  assert.equal(calls[1].kind, 'verify');
  assert.equal(calls[1].temperature, 0);
  assert.match(calls[1].prompt, /markedCorrectOptionId/);
});

test('the checker rejects a set when any criterion fails for any question', async () => {
  const questions = validateGeneratedQuestions(validSet(), input);
  for (const criterion of VERIFICATION_CRITERIA) {
    const verdict = evaluateVerification(mockVerdict(questions, { fail: (index, name) => index === 3 && name === criterion }), questions);
    assert.equal(verdict.passed, false, criterion);
    assert.match(verdict.issues[0], new RegExp(`Question 4 failed ${criterion}`));
  }
});

test('the checker rejects missing, duplicated or non-boolean verdicts', () => {
  const questions = validateGeneratedQuestions(validSet(), input);
  const verdict = mockVerdict(questions);
  assert.equal(evaluateVerification({ questions: verdict.questions.slice(1) }, questions).passed, false);
  assert.equal(evaluateVerification({ questions: [...verdict.questions, verdict.questions[0]] }, questions).passed, false);
  const loose = mockVerdict(questions);
  loose.questions[0].adviceIsSafe = 'true';
  assert.equal(evaluateVerification(loose, questions).passed, false);
  assert.throws(() => evaluateVerification({ verdicts: [] }, questions), QuestionGenerationError);
});

test('provider calls are retried only while the provider is overloaded (HTTP 500/502/503/504)', async () => {
  const { withProviderRetry } = require('../lib/questionGeneration.js');
  const waits = [];
  const sleep = async (ms) => { waits.push(ms); };
  let calls = 0;
  const flaky = async () => { calls += 1; if (calls < 3) throw Object.assign(new Error('overloaded'), { status: 503 }); return 'ok'; };
  assert.equal(await withProviderRetry(flaky, { sleep, delayMs: 10 }), 'ok');
  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);

  calls = 0;
  const alwaysBusy = async () => { calls += 1; throw Object.assign(new Error('overloaded'), { status: 503 }); };
  await assert.rejects(withProviderRetry(alwaysBusy, { sleep, delayMs: 10 }), { status: 503 });
  assert.equal(calls, 3, 'one call plus at most two retries');

  for (const status of [400, 401, 403, 404, 429]) {
    calls = 0;
    const wrong = async () => { calls += 1; throw Object.assign(new Error('no'), { status }); };
    await assert.rejects(withProviderRetry(wrong, { sleep, delayMs: 10 }), { status });
    assert.equal(calls, 1, `status ${status} is not retried`);
  }
});

test('an overloaded provider maps to the busy category, not a provider error', async () => {
  const { generateQuestions, QuestionGenerationError } = require('../lib/questionGeneration.js');
  const input = { topicId: 'phone', topicName: 'Phone', difficulty: 'easy', questionCount: 5, learningObjectives: ['Pause'] };
  const provider = async () => { throw Object.assign(new Error('overloaded'), { status: 503 }); };
  await assert.rejects(generateQuestions(input, '', provider), (error) => error instanceof QuestionGenerationError && error.code === 'busy' && error.providerStatus === 503);
});
