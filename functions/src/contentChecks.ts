import type { GeneratedQuestion } from './questionGeneration';

/**
 * Deterministic content checks run on every generated set before the AI
 * answer check. They catch problems that rules can detect reliably: unsafe
 * contact details, links, placeholder text, ambiguous options, duplicated
 * questions and wording that is too long for comfortable reading.
 */

export const TEXT_LIMITS = {
  prompt: { min: 10, max: 220 },
  scenario: { min: 20, max: 700 },
  option: { min: 2, max: 160 },
  explanation: { min: 30, max: 600 },
} as const;
export const MAX_WORDS_PER_SENTENCE = 35;

const LINK_PATTERN = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|my|net|org|info|link|xyz|io|co|app|online|site|shop)\b/i;
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Seven or more digits (optionally separated by spaces or dashes) looks like a phone,
// account or card number. Short numbers such as the NSRC hotline 997 are allowed.
const LONG_NUMBER_PATTERN = /(?:\d[\s-]?){7,}/;
const PLACEHOLDER_PATTERN = /lorem ipsum|\[[^\]]*\]|\{[^}]*\}|\bTODO\b|\bTBD\b|<[^>]+>/i;
const AMBIGUOUS_OPTION_PATTERN = /\b(?:all|none|both) of the above\b/i;

function sentenceWordCounts(text: string): number[] {
  return text.split(/[.!?]+(?:\s|$)/).map((sentence) => sentence.trim()).filter(Boolean)
    .map((sentence) => sentence.split(/\s+/).length);
}

function checkText(label: string, text: string, limit: { min: number; max: number }, issues: string[]) {
  const length = text.trim().length;
  if (length < limit.min || length > limit.max) issues.push(`${label} length ${length} is outside ${limit.min}-${limit.max} characters`);
  if (LINK_PATTERN.test(text)) issues.push(`${label} contains a web link or address`);
  if (EMAIL_PATTERN.test(text)) issues.push(`${label} contains an email address`);
  if (LONG_NUMBER_PATTERN.test(text)) issues.push(`${label} contains a phone, account or card-like number`);
  if (PLACEHOLDER_PATTERN.test(text)) issues.push(`${label} contains placeholder or markup text`);
  if (sentenceWordCounts(text).some((count) => count > MAX_WORDS_PER_SENTENCE)) {
    issues.push(`${label} has a sentence longer than ${MAX_WORDS_PER_SENTENCE} words`);
  }
}

/** Returns a list of human-readable issues; an empty list means the set passed. */
export function checkQuestionContent(questions: GeneratedQuestion[], options: { allowRepeatedPrompts?: boolean } = {}): string[] {
  const issues: string[] = [];
  const prompts = new Set<string>();
  const scenarios = new Set<string>();
  questions.forEach((question, index) => {
    const at = `Question ${index + 1}`;
    checkText(`${at} prompt`, question.prompt, TEXT_LIMITS.prompt, issues);
    checkText(`${at} scenario`, question.scenario, TEXT_LIMITS.scenario, issues);
    checkText(`${at} explanation`, question.explanation, TEXT_LIMITS.explanation, issues);
    question.options.forEach((option, optionIndex) => {
      checkText(`${at} option ${optionIndex + 1}`, option.text, TEXT_LIMITS.option, issues);
      if (AMBIGUOUS_OPTION_PATTERN.test(option.text)) issues.push(`${at} option ${optionIndex + 1} uses an "of the above" answer`);
    });
    const prompt = question.prompt.trim().toLocaleLowerCase();
    const scenario = question.scenario.trim().toLocaleLowerCase();
    if (prompts.has(prompt) && !options.allowRepeatedPrompts) issues.push(`${at} repeats an earlier question prompt`);
    if (scenarios.has(scenario)) issues.push(`${at} repeats an earlier scenario`);
    prompts.add(prompt);
    scenarios.add(scenario);
  });
  return issues;
}
