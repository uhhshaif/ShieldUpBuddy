// MOCK Gemini responses for automated tests only. This is not AI-generated
// content and must never be presented as Gemini output; sets saved with it are
// labelled source: 'mock-generated'. No network request is made.
const { VERIFICATION_CRITERIA } = require('../../lib/questionGeneration.js');

// Every mock scenario gets its own made-up words so that the near-duplicate check
// (which compares situations across a topic) treats them as different situations.
let scenarioCounter = 0;
const distinctWords = () => {
  scenarioCounter += 1;
  return Array.from({ length: 10 }, (_, index) => `zq${scenarioCounter}w${String.fromCharCode(97 + index)}`).join(' ');
};

function mockQuestionSet(topicId, difficulty, { count = 5, mutate } = {}) {
  const questions = Array.from({ length: count }, (_, index) => ({
    id: `mock-${index + 1}`,
    topicId,
    difficulty,
    prompt: `Mock question ${index + 1}: what is the safest thing for Aminah to do?`,
    scenario: `This is a mock test scenario ${index + 1} for ${topicId} at ${difficulty} level. Aminah in Ipoh gets an unexpected request for RM500. Mock words: ${distinctWords()}.`,
    options: [
      { id: 'pause-check', text: `Pause and check through an official channel (mock ${index + 1})` },
      { id: 'pay-now', text: `Pay the RM500 straight away (mock ${index + 1})` },
      { id: 'share-code', text: `Share the one-time code (mock ${index + 1})` },
      { id: 'keep-secret', text: `Keep the request secret (mock ${index + 1})` },
    ],
    correctOptionId: 'pause-check',
    explanation: `Mock explanation ${index + 1}: pausing and checking through an official channel is the safest choice.`,
  }));
  const set = { topicId, difficulty, questions };
  return mutate ? mutate(set) : set;
}

function mockVerdict(questions, { fail } = {}) {
  return {
    questions: questions.map((question, index) => ({
      id: question.id,
      ...Object.fromEntries(VERIFICATION_CRITERIA.map((name) => [name, !(fail && fail(index, name))])),
      issue: fail && VERIFICATION_CRITERIA.some((name) => fail(index, name)) ? 'mock checker objection' : '',
    })),
  };
}

const isVerification = (prompt) => prompt.startsWith('You are a strict cybersecurity education checker');

/**
 * Returns a provider and a log of calls. Options:
 *  - generationError / verificationError: Error to throw for that request
 *  - mutate(set): change the generated set (to simulate invalid output)
 *  - failCheck(index, criterion): make the mock checker reject a question
 *  - rawGeneration: return this text instead of a generated set
 */
function mockProvider(options = {}) {
  const calls = [];
  const provider = async (prompt, schema, model, temperature) => {
    const kind = isVerification(prompt) ? 'verify' : 'generate';
    calls.push({ kind, prompt, model, temperature });
    if (kind === 'generate') {
      if (options.generationError) throw options.generationError;
      if (options.rawGeneration !== undefined) return options.rawGeneration;
      const [, topicId, difficulty] = /Topic ID: ([a-z]+)\. .*Difficulty: ([a-z]+)\./.exec(prompt) ?? [];
      return JSON.stringify(mockQuestionSet(topicId, difficulty, { mutate: options.mutate }));
    }
    if (options.verificationError) throw options.verificationError;
    const items = JSON.parse(prompt.slice(prompt.indexOf('Questions:\n') + 'Questions:\n'.length));
    return JSON.stringify(mockVerdict(items, { fail: options.failCheck }));
  };
  return { provider, calls };
}

module.exports = { mockQuestionSet, mockVerdict, mockProvider };
