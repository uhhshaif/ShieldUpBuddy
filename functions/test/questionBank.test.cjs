const test = require('node:test');
const assert = require('node:assert/strict');
const { attemptSize, drawQuestions, findSimilarQuestions, similarity, QUESTION_BANK_TARGET, MAX_BANK_SIZE } = require('../lib/questionBank.js');
const { buildGenerationPrompt } = require('../lib/questionGeneration.js');
const { validateGenerationRequest, InvalidGenerationRequest } = require('../lib/generationRequest.js');

const bank = Array.from({ length: 15 }, (_, index) => `q${index + 1}`);
// Deterministic "random" source that cycles through values, so tests are repeatable.
const seeded = (seed = 7) => { let value = seed; return (max) => { value = (value * 1103515245 + 12345) % 2147483648; return value % max; }; };

test('the target bank is 15 questions per level and a bank can never exceed the hard limit', () => {
  assert.equal(QUESTION_BANK_TARGET, 15);
  assert.ok(MAX_BANK_SIZE >= QUESTION_BANK_TARGET);
});

test('attempt size: five from a bank; older sets without questionsPerAttempt show every question', () => {
  assert.equal(attemptSize({ questionIds: bank, questionsPerAttempt: 5 }), 5);
  assert.equal(attemptSize({ questionIds: bank.slice(0, 5), questionsPerAttempt: 5 }), 5);
  assert.equal(attemptSize({ questionIds: bank.slice(0, 3) }), 3, 'legacy 3-question starter set');
  assert.equal(attemptSize({ questionIds: bank.slice(0, 3), questionsPerAttempt: 5 }), 3, 'never more than the bank');
  assert.equal(attemptSize({ questionIds: bank, questionsPerAttempt: 'five' }), 15, 'invalid value falls back to the whole bank');
});

test('three attempts on a 15-question bank show 15 different questions before anything repeats', () => {
  const random = seeded();
  let seen = [];
  const shown = [];
  for (let round = 0; round < 3; round += 1) {
    const draw = drawQuestions(bank, seen, 5, random);
    assert.equal(draw.questionIds.length, 5);
    assert.equal(new Set(draw.questionIds).size, 5, 'no repeats inside one attempt');
    shown.push(...draw.questionIds);
    seen = draw.seenQuestionIds;
  }
  assert.equal(new Set(shown).size, 15, 'every question shown once');
  assert.deepEqual(seen, [], 'the round resets after the whole bank has been seen');
  const fourth = drawQuestions(bank, seen, 5, random);
  assert.equal(new Set(fourth.questionIds).size, 5);
});

test('when fewer unseen questions remain than one attempt needs, they are all used and the rest are filled without duplicates', () => {
  const twelveSeen = bank.slice(0, 12);
  const draw = drawQuestions(bank, twelveSeen, 5, seeded(3));
  for (const id of ['q13', 'q14', 'q15']) assert.ok(draw.questionIds.includes(id), `${id} (unseen) must be included`);
  assert.equal(new Set(draw.questionIds).size, 5);
  assert.equal(draw.seenQuestionIds.length, 2, 'the two filler questions start the next round');
  assert.ok(draw.seenQuestionIds.every((id) => twelveSeen.includes(id)));
});

test('seen questions that are no longer in the bank are ignored, and order is randomised', () => {
  const draw = drawQuestions(bank.slice(0, 5), ['removed-1', 'removed-2'], 5, seeded(11));
  assert.deepEqual([...draw.questionIds].sort(), bank.slice(0, 5).sort());
  const orders = new Set(Array.from({ length: 10 }, (_, index) => drawQuestions(bank, [], 5, seeded(index + 1)).questionIds.join(',')));
  assert.ok(orders.size > 1, 'different seeds give different draws');
});

test('similar situations are detected across levels and within a new set; different situations pass', () => {
  const existing = [{ id: 'ai-phone-easy-v1-r1-q1', difficulty: 'easy', prompt: 'What should Puan Aminah do?',
    scenario: 'Puan Aminah gets a call from someone saying he is from her bank. He says her account is frozen and asks for the OTP sent to her phone.' }];
  const reworded = { prompt: 'What should Encik Lim do?',
    scenario: 'Encik Lim gets a call from someone saying he is from his bank. He says the account is frozen and asks for the OTP sent to his phone.' };
  const different = { prompt: 'What is the safest choice?',
    scenario: 'A caller claims to be a police officer. He says your identity card was used for money laundering and you must transfer savings to a safe account.' };
  assert.ok(similarity(existing[0].scenario, reworded.scenario) > 0.5);
  assert.match(findSimilarQuestions([reworded], existing)[0], /too similar to an existing easy question/);
  assert.deepEqual(findSimilarQuestions([different], existing), []);
  assert.match(findSimilarQuestions([different, { ...different, prompt: 'What should you do next?' }], [])[0], /too similar to question 1 of the same set/);
});

test('the generation prompt lists situations already used so new questions are different', () => {
  const prompt = buildGenerationPrompt({ topicId: 'phone', topicName: 'Phone scams', difficulty: 'medium', questionCount: 5, learningObjectives: ['Hang up'],
    avoidSituations: ['(easy) A caller says your bank account is frozen.'] });
  assert.match(prompt, /already used in this topic/);
  assert.match(prompt, /\(easy\) A caller says your bank account is frozen\./);
  const plain = buildGenerationPrompt({ topicId: 'phone', topicName: 'Phone scams', difficulty: 'medium', questionCount: 5, learningObjectives: ['Hang up'] });
  assert.doesNotMatch(plain, /already used in this topic/);
});

test('generation requests accept extend, but never together with regenerate', () => {
  assert.equal(validateGenerationRequest({ topicId: 'phone', difficulty: 'easy', extend: true }, 5).extend, true);
  assert.equal(validateGenerationRequest({ topicId: 'phone', difficulty: 'easy' }, 5).extend, false);
  assert.throws(() => validateGenerationRequest({ topicId: 'phone', difficulty: 'easy', extend: true, regenerate: true }, 5), InvalidGenerationRequest);
  assert.throws(() => validateGenerationRequest({ topicId: 'phone', difficulty: 'easy', extend: 'yes' }, 5), InvalidGenerationRequest);
});

test('every level has its own story ideas: enough of them, distinct, safe, and never shared between levels of a topic', () => {
  const { SCENARIO_IDEAS, shuffled } = require('../lib/scenarioIdeas.js');
  for (const topicId of ['phone', 'phishing', 'shopping', 'relationship', 'investment', 'family', 'passwords']) {
    const seen = new Map();
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const ideas = SCENARIO_IDEAS[topicId][difficulty];
      assert.ok(ideas.length >= 8, `${topicId} ${difficulty} has enough ideas`);
      assert.equal(new Set(ideas).size, ideas.length, `${topicId} ${difficulty} ideas are distinct`);
      for (const idea of ideas) {
        assert.doesNotMatch(idea, /https?:|www\.|@|\d{6,}/, 'ideas contain no links, emails or long numbers');
        assert.ok(!seen.has(idea), `"${idea}" is used by both ${seen.get(idea)} and ${difficulty} of ${topicId}`);
        seen.set(idea, difficulty);
      }
    }
  }
  const list = [1, 2, 3, 4, 5];
  assert.deepEqual([...shuffled(list)].sort(), list);
  assert.deepEqual(list, [1, 2, 3, 4, 5], 'shuffling does not change the original list');
});

test('each request gets one idea per question, unused ideas of the level first', () => {
  const { SCENARIO_IDEAS, pickScenarioIdeas } = require('../lib/scenarioIdeas.js');
  const all = SCENARIO_IDEAS.phone.hard;
  assert.equal(pickScenarioIdeas('phone', 'hard').length, 5);
  assert.equal(pickScenarioIdeas('phone', 'hard', 2).length, 2);
  const unused = all.slice(0, 3);
  const used = all.slice(3);
  for (let run = 0; run < 20; run += 1) {
    const picked = pickScenarioIdeas('phone', 'hard', 3, used);
    assert.deepEqual([...picked].sort(), [...unused].sort(), 'only unused ideas are picked while enough remain');
    const more = pickScenarioIdeas('phone', 'hard', 5, used);
    assert.deepEqual([...more.slice(0, 3)].sort(), [...unused].sort(), 'unused ideas come first');
    assert.ok(more.slice(3).every((idea) => used.includes(idea)), 'used ideas are only a fallback');
    assert.equal(new Set(more).size, 5, 'no idea is assigned twice in one request');
  }
  assert.deepEqual(pickScenarioIdeas('unknown-topic', 'easy'), []);
});

test('the generation prompt assigns one numbered idea to each question, and the schema asks for that many questions', () => {
  const { generationSchemaFor } = require('../lib/questionGeneration.js');
  const prompt = buildGenerationPrompt({ topicId: 'phone', topicName: 'Phone scams', difficulty: 'hard', questionCount: 2, learningObjectives: ['Hang up'],
    scenarioIdeas: ['A caller knows your branch name.', 'A caller says the line is still open.'] });
  assert.match(prompt, /Create exactly 2 original/);
  assert.match(prompt, /Assigned ideas for this hard level\. Write question 1 about idea 1, question 2 about idea 2/);
  assert.match(prompt, /1\. A caller knows your branch name\.\n2\. A caller says the line is still open\./);
  const schema = generationSchemaFor(2);
  assert.equal(schema.properties.questions.minItems, 2);
  assert.equal(schema.properties.questions.maxItems, 2);
  assert.equal(generationSchemaFor(5).properties.questions.maxItems, 5);
});

test('a bank is topped up to the next multiple of five after questions are retired', () => {
  const { topUpCount } = require('../lib/questionBank.js');
  assert.deepEqual([5, 6, 7, 8, 9, 10, 11, 13, 14, 15].map(topUpCount), [5, 4, 3, 2, 1, 5, 4, 2, 1, 5]);
});

test('retiring questions keeps at least one attempt in the bank and only removes IDs that are in it', () => {
  const { planRetirement } = require('../lib/questionBank.js');
  const bank = Array.from({ length: 15 }, (_, index) => `q${index + 1}`);
  const ok = planRetirement(bank, ['q2', 'q7', 'q9']);
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.retired, ['q2', 'q7', 'q9']);
  assert.equal(ok.remaining.length, 12);
  assert.ok(!ok.remaining.some((id) => ['q2', 'q7', 'q9'].includes(id)));
  assert.deepEqual(ok.remaining, bank.filter((id) => !['q2', 'q7', 'q9'].includes(id)), 'the other questions keep their order');
  assert.equal(planRetirement(bank, bank.slice(0, 10)).problems.length, 0, 'retiring down to exactly five is allowed');
  assert.match(planRetirement(bank, bank.slice(0, 11)).problems.join(' '), /At least 5 questions must remain/);
  assert.match(planRetirement(bank, ['q1', 'other-q3']).problems.join(' '), /Not in this level's bank: other-q3/);
  assert.match(planRetirement(bank, ['q1', 'q1']).problems.join(' '), /more than once/);
  assert.match(planRetirement(bank, []).problems.join(' '), /at least one/);
});


test('an authored addition must end the bank on a whole set of five, with at most ten questions', () => {
  const { validExtensionSize } = require('../lib/questionBank.js');
  assert.ok(validExtensionSize(5, 10));
  assert.ok(validExtensionSize(5, 5));
  assert.ok(validExtensionSize(12, 3));
  assert.ok(validExtensionSize(7, 8));
  assert.ok(!validExtensionSize(5, 9), 'must end on a multiple of five');
  assert.ok(!validExtensionSize(5, 15), 'at most ten at a time');
  assert.ok(!validExtensionSize(15, 0));
  assert.ok(!validExtensionSize(25, 10), 'never past the bank limit');
});

test('authored requests are checked for shape and labelled honestly', () => {
  const { validateAuthoredRequest, InvalidGenerationRequest } = require('../lib/generationRequest.js');
  const { GENERATED_SOURCES } = require('../lib/questionSetStore.js');
  assert.ok(GENERATED_SOURCES.includes('claude-authored'));
  const set = { topicId: 'phone', difficulty: 'hard', questions: [{}] };
  assert.equal(validateAuthoredRequest({ topicId: 'phone', difficulty: 'hard', set }).set, set);
  assert.throws(() => validateAuthoredRequest({ topicId: 'phone', difficulty: 'easy', set }), InvalidGenerationRequest, 'set must match the level');
  assert.throws(() => validateAuthoredRequest({ topicId: 'phone', difficulty: 'hard', set, source: 'gemini-generated' }), InvalidGenerationRequest, 'the caller cannot choose the label');
  assert.throws(() => validateAuthoredRequest({ topicId: 'phone', difficulty: 'hard', set: { ...set, questions: 'x' } }), InvalidGenerationRequest);
  assert.throws(() => validateAuthoredRequest({ topicId: 'nope', difficulty: 'hard', set }), InvalidGenerationRequest);
  assert.throws(() => validateAuthoredRequest({ topicId: 'phone', difficulty: 'hard', set: { ...set, questions: [{ text: 'x'.repeat(50_000) }] } }), InvalidGenerationRequest, 'size limit');
});
