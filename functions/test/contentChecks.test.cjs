const test = require('node:test');
const assert = require('node:assert/strict');
const { checkQuestionContent } = require('../lib/contentChecks.js');
const { mockQuestionSet } = require('./fixtures/mockGemini.cjs');

const set = () => mockQuestionSet('phishing', 'medium').questions;
const issuesWith = (field, value, index = 0) => {
  const questions = set();
  if (field.startsWith('option')) questions[index].options[0] = { ...questions[index].options[0], text: value };
  else questions[index] = { ...questions[index], [field]: value };
  return checkQuestionContent(questions);
};

test('a well-formed set passes the content checks', () => {
  assert.deepEqual(checkQuestionContent(set()), []);
});

test('links, email addresses and phone or account numbers are rejected', () => {
  for (const unsafe of ['Visit https://bank-help.example to fix it.', 'Go to www.example.com now.', 'Open maybank2u-secure.com today.', 'Email help@bank-verify.my for help.',
    'Call 012-345 6789 at once.', 'Transfer to account 1234567890 now.']) {
    assert.ok(issuesWith('scenario', `A fictional message in Malaysia says: ${unsafe}`).length > 0, unsafe);
  }
});

test('the NSRC 997 hotline and RM amounts are allowed', () => {
  assert.deepEqual(issuesWith('explanation', 'If money was sent, call the National Scam Response Centre on 997 at once. Then call your bank about the RM2,500.'), []);
});

test('placeholders, "of the above" answers, long sentences and bad lengths are rejected', () => {
  assert.ok(issuesWith('prompt', 'What should [NAME] do next here?').length);
  assert.ok(issuesWith('option', 'All of the above').length);
  assert.ok(issuesWith('option', 'None of the above').length);
  const longSentence = `${Array.from({ length: 40 }, () => 'word').join(' ')}.`;
  assert.ok(issuesWith('explanation', longSentence).some((issue) => /longer than 35 words/.test(issue)));
  assert.ok(issuesWith('explanation', 'Too short.').some((issue) => /length/.test(issue)));
  assert.ok(issuesWith('prompt', 'x'.repeat(300)).some((issue) => /length/.test(issue)));
});

test('repeated prompts or scenarios within a set are rejected', () => {
  const questions = set();
  questions[4] = { ...questions[4], prompt: questions[0].prompt };
  assert.ok(checkQuestionContent(questions).some((issue) => /repeats an earlier question prompt/.test(issue)));
  const scenarios = set();
  scenarios[2] = { ...scenarios[2], scenario: scenarios[1].scenario };
  assert.ok(checkQuestionContent(scenarios).some((issue) => /repeats an earlier scenario/.test(issue)));
});
