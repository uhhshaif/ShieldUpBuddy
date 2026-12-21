import { randomInt } from 'node:crypto';
import { QUESTIONS_PER_SET } from './questionGeneration';

/**
 * Question banks: each level (topic x difficulty) keeps a bank of questions in
 * activity.questionIds. Every attempt shows QUESTIONS_PER_ATTEMPT of them, drawn
 * by the server, preferring questions the learner has not seen yet.
 */

/** Target bank size per level used by the admin batch (3 rounds of 5 before any repeat). */
export const QUESTION_BANK_TARGET = 15;
/** Hard upper limit for one level's bank. */
export const MAX_BANK_SIZE = 30;
export const DRAWS_COLLECTION = 'questionDraws';

/**
 * How many questions the next extension of a bank adds: a full set of five, or after
 * questions were retired, just enough to reach the next multiple of five (13 -> 2 -> 15).
 */
export function topUpCount(bankSize: number): number {
  const remainder = bankSize % QUESTIONS_PER_SET;
  return remainder === 0 ? QUESTIONS_PER_SET : QUESTIONS_PER_SET - remainder;
}

/** Most questions one admin-authored addition may bring (they are checked by the AI in one request). */
export const MAX_QUESTIONS_PER_ADDITION = 10;

/**
 * Whether adding `count` questions to a bank of `bankSize` keeps it aligned to whole sets of five
 * and within the limits. Generated extensions use exactly topUpCount(bankSize); an
 * admin-authored addition may also bring the next full set in the same request.
 */
export function validExtensionSize(bankSize: number, count: number): boolean {
  return Number.isSafeInteger(count) && count >= 1 && count <= MAX_QUESTIONS_PER_ADDITION
    && bankSize + count <= MAX_BANK_SIZE && (bankSize + count) % QUESTIONS_PER_SET === 0;
}

/**
 * Checks a request to retire questions from a level's bank and returns the bank that remains.
 * Retiring only removes IDs from the bank: question documents, answer keys and learner records
 * are kept. Every ID must be in the bank, and at least one attempt's worth must remain.
 */
export function planRetirement(bank: readonly string[], retire: readonly string[]): { remaining: string[]; retired: string[]; problems: string[] } {
  const problems: string[] = [];
  const retired = [...new Set(retire)];
  if (retired.length === 0) problems.push('Name at least one question to retire.');
  if (retired.length !== retire.length) problems.push('A question is listed more than once.');
  const missing = retired.filter((id) => !bank.includes(id));
  if (missing.length) problems.push(`Not in this level's bank: ${missing.join(', ')}`);
  const remaining = bank.filter((id) => !retired.includes(id));
  if (remaining.length < QUESTIONS_PER_SET) problems.push(`At least ${QUESTIONS_PER_SET} questions must remain in the bank (this would leave ${remaining.length}).`);
  return { remaining, retired, problems };
}

/**
 * How many questions one attempt shows. Older activities without questionsPerAttempt
 * show every question, exactly as before.
 */
export function attemptSize(activity: { questionIds?: unknown; questionsPerAttempt?: unknown }): number {
  const bankSize = Array.isArray(activity.questionIds) ? activity.questionIds.length : 0;
  const perAttempt = activity.questionsPerAttempt;
  if (Number.isSafeInteger(perAttempt) && (perAttempt as number) >= 1) return Math.min(perAttempt as number, bankSize);
  return bankSize;
}

export type RandomInt = (maxExclusive: number) => number;

function shuffled<T>(items: readonly T[], random: RandomInt): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = random(index + 1);
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

export interface Draw {
  questionIds: string[];
  /** Questions seen in the current round, including this draw. Resets when every question has been seen. */
  seenQuestionIds: string[];
}

/**
 * Picks `size` questions in random order. Unseen questions come first; when fewer
 * than `size` are left the round ends, the remaining unseen ones are still used, and
 * the rest are drawn from questions not already in this draw.
 */
export function drawQuestions(bank: readonly string[], previouslySeen: readonly string[], size: number, random: RandomInt = randomInt): Draw {
  const count = Math.min(size, bank.length);
  const seen = new Set(previouslySeen.filter((id) => bank.includes(id)));
  const unseen = shuffled(bank.filter((id) => !seen.has(id)), random);
  if (unseen.length >= count) {
    const questionIds = unseen.slice(0, count);
    const nextSeen = [...seen, ...questionIds];
    return { questionIds, seenQuestionIds: nextSeen.length >= bank.length ? [] : nextSeen };
  }
  // New round: finish the unseen ones, then fill from the rest of the bank.
  const filler = shuffled(bank.filter((id) => !unseen.includes(id)), random).slice(0, count - unseen.length);
  const questionIds = shuffled([...unseen, ...filler], random);
  return { questionIds, seenQuestionIds: [...filler] };
}

// ------------------------------------------------------------ duplicate checks

const STOP_WORDS = new Set(('a an the and or but if then so to of in on at by for with from into about as is are was were be been being '
  + 'you your yours he she they them their his her it its we our this that these those there here what which who whom when where why how '
  + 'do does did done has have had can could should would will may might must not no yes very just also than too some any each '
  + 'puan encik mak cik pak cik aunty uncle rm').split(/\s+/));

/** Meaningful words of a text (lower case, no stop words, no very short words). */
export function contentWords(text: string): Set<string> {
  return new Set(text.toLocaleLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter((word) => word.length > 3 && !STOP_WORDS.has(word)));
}

export function similarity(a: string, b: string): number {
  const left = contentWords(a);
  const right = contentWords(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

/** Above this word overlap (Jaccard) two scenarios count as the same situation. */
export const SIMILARITY_LIMIT = 0.5;

export interface ExistingQuestion {
  id: string;
  difficulty: string;
  scenario: string;
  prompt: string;
}

const situation = (question: { scenario: string; prompt: string }) => `${question.scenario} ${question.prompt}`;

/** Flags new questions that repeat a situation already used in the topic (any level) or in the same new set. */
export function findSimilarQuestions(newQuestions: Array<{ scenario: string; prompt: string }>, existing: readonly ExistingQuestion[]): string[] {
  const issues: string[] = [];
  newQuestions.forEach((question, index) => {
    const text = situation(question);
    const match = existing.find((item) => similarity(text, situation(item)) > SIMILARITY_LIMIT);
    if (match) issues.push(`Question ${index + 1} is too similar to an existing ${match.difficulty} question in this topic (${match.id})`);
    const earlier = newQuestions.slice(0, index).findIndex((item) => similarity(text, situation(item)) > SIMILARITY_LIMIT);
    if (earlier >= 0) issues.push(`Question ${index + 1} is too similar to question ${earlier + 1} of the same set`);
  });
  return issues;
}
