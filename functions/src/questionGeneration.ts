import { GoogleGenAI } from '@google/genai';
import { guidanceFor, UNSAFE_ADVICE_EXAMPLES } from './vettedGuidance';

/**
 * Questions are generated and checked five at a time; a level's bank grows in sets of five.
 * A bank that is not a multiple of five (after questions were retired) is first topped up
 * with just enough questions to reach the next multiple of five.
 */
export const QUESTIONS_PER_SET = 5;
export const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface GeneratedQuestion {
  id: string;
  prompt: string;
  scenario: string;
  options: Array<{ id: string; text: string }>;
  correctOptionId: string;
  explanation: string;
}

export interface QuestionSetInput {
  topicId: string;
  topicName: string;
  difficulty: Difficulty;
  questionCount: number;
  learningObjectives: string[];
  /** The topic's own learning guide text (headings, paragraphs and key takeaways). */
  learningGuide?: string[];
  /** Situations already used in this topic (all levels). New questions must not repeat them. */
  avoidSituations?: string[];
  /**
   * Assigned ideas for this level (see scenarioIdeas.ts): one per question, in order, so
   * every new question tells a different story and none retells an earlier one.
   */
  scenarioIdeas?: string[];
}

export class QuestionGenerationError extends Error {
  /** providerStatus: the provider's HTTP status only (never its message, which could echo request data). */
  constructor(readonly code: 'invalid-output' | 'provider-error' | 'rate-limit' | 'busy' | 'timeout', readonly providerStatus?: number) {
    super(code);
  }
}

export function validateGeneratedQuestions(value: unknown, input: QuestionSetInput): GeneratedQuestion[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new QuestionGenerationError('invalid-output');
  const record = value as Record<string, unknown>;
  if (record.topicId !== input.topicId || record.difficulty !== input.difficulty || !Array.isArray(record.questions)
    || record.questions.length !== input.questionCount) throw new QuestionGenerationError('invalid-output');
  const ids = new Set<string>();
  const result = record.questions.map((raw: unknown): GeneratedQuestion => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new QuestionGenerationError('invalid-output');
    const question = raw as Record<string, unknown>;
    const clean = (item: unknown): item is string => typeof item === 'string' && item.trim().length > 0;
    if (!clean(question.id) || !/^[a-zA-Z0-9_-]{1,80}$/.test(question.id) || ids.has(question.id)
      || !clean(question.prompt) || !clean(question.scenario) || !clean(question.explanation)
      || question.topicId !== input.topicId || question.difficulty !== input.difficulty
      || !Array.isArray(question.options) || question.options.length !== 4) throw new QuestionGenerationError('invalid-output');
    ids.add(question.id);
    const optionIds = new Set<string>();
    const optionTexts = new Set<string>();
    const options = question.options.map((rawOption: unknown) => {
      if (!rawOption || typeof rawOption !== 'object' || Array.isArray(rawOption)) throw new QuestionGenerationError('invalid-output');
      const option = rawOption as Record<string, unknown>;
      const optionText = clean(option.text) ? option.text.trim() : '';
      const normalizedText = optionText.toLocaleLowerCase();
      if (!clean(option.id) || !/^[a-zA-Z0-9_-]{1,80}$/.test(option.id) || optionIds.has(option.id)
        || !normalizedText || optionTexts.has(normalizedText)) {
        throw new QuestionGenerationError('invalid-output');
      }
      optionIds.add(option.id);
      optionTexts.add(normalizedText);
      return { id: option.id, text: optionText };
    });
    if (!clean(question.correctOptionId) || !optionIds.has(question.correctOptionId)) throw new QuestionGenerationError('invalid-output');
    return {
      id: question.id,
      prompt: question.prompt.trim(), scenario: question.scenario.trim(), options,
      correctOptionId: question.correctOptionId, explanation: question.explanation.trim(),
    };
  });
  return result;
}

export function validateGeneratedText(text: string, input: QuestionSetInput): GeneratedQuestion[] {
  try {
    return validateGeneratedQuestions(JSON.parse(text), input);
  } catch {
    throw new QuestionGenerationError('invalid-output');
  }
}

export const DIFFICULTY_RUBRIC: Record<Difficulty, string> = {
  easy: 'Easy: one clear warning sign per scenario, short everyday situations, direct questions and one obviously safest action. Suitable for someone new to the topic.',
  medium: 'Medium: two or more warning signs in a more detailed situation. Learners compare details or choose between plausible actions using what they learned.',
  hard: 'Hard: realistic situations where warning signs are less obvious or mixed with genuine-looking details. Learners apply several safety ideas together. Never use trick questions or ambiguity: one answer must still be clearly safest.',
};

function bulletList(items: string[]): string {
  return items.map((item) => `- ${item}`).join('\n');
}

function numberedList(items: string[]): string {
  return items.map((item, index) => `${index + 1}. ${item}`).join('\n');
}

export function buildGenerationPrompt(input: QuestionSetInput): string {
  return [
    `Create exactly ${input.questionCount} original multiple-choice questions for elderly Malaysian learners aged 60 and above.`,
    `Topic ID: ${input.topicId}. Topic: ${input.topicName}. Difficulty: ${input.difficulty}.`,
    `Difficulty requirements: ${DIFFICULTY_RUBRIC[input.difficulty]}`,
    `Learning objectives:\n${bulletList(input.learningObjectives)}`,
    input.learningGuide?.length ? `The learner has just read this learning guide. Stay consistent with it:\n${bulletList(input.learningGuide)}` : '',
    `Base every correct answer and explanation on this vetted guidance. Do not contradict it:\n${bulletList(guidanceFor(input.topicId))}`,
    `Never present any of these as the safe action:\n${bulletList(UNSAFE_ADVICE_EXAMPLES)}`,
    'Scenarios: fictional situations in Malaysia (for example amounts in RM, Malaysian places, common Malaysian names, local organisations described generally such as "your bank" or "a courier company"). '
      + 'Never include web links, email addresses, real phone numbers, account numbers, card numbers, codes or real personal data. The only number you may mention is the NSRC hotline 997.',
    'Language: plain, respectful English for older adults. Short sentences of no more than 20 words. Explain any technical word such as OTP or TAC. No jargon, no slang, no blame.',
    input.avoidSituations?.length
      ? `These situations are already used in this topic at some level. Write completely different situations (different people, places, channels and tricks) and test different ideas or angles. Do not reuse or lightly reword any of them:\n${bulletList(input.avoidSituations)}`
      : '',
    input.scenarioIdeas?.length
      ? `Assigned ideas for this ${input.difficulty} level. Write question 1 about idea 1, question 2 about idea 2, and so on: one question per idea, in this order. `
        + 'Keep each question clearly about its own idea (do not merge ideas or swap in a different scam). Add realistic Malaysian details, '
        + `and write each one to match the ${input.difficulty} difficulty requirements above:\n${numberedList(input.scenarioIdeas)}`
      : '',
    'Questions: each tests a different idea from the topic. Four distinct, plausible options. Exactly one clearly safest answer. Never use "all of the above" or "none of the above".',
    'Explanations: one to three short sentences saying why the answer is the safest choice and what the learner should do.',
    'Return one JSON object with topicId, difficulty and questions. Every question must include id, topicId, difficulty, prompt, scenario, options (four objects with id and text), correctOptionId and explanation.',
    'This is educational material; do not claim that any action guarantees protection.',
  ].filter(Boolean).join('\n\n');
}

/** Response schema for a set of `count` questions (5, or fewer when topping up a bank). */
export const generationSchemaFor = (count: number) => ({
  type: 'OBJECT',
  properties: {
    topicId: { type: 'STRING' },
    difficulty: { type: 'STRING', enum: [...DIFFICULTIES] },
    questions: { type: 'ARRAY', minItems: count, maxItems: count, items: { type: 'OBJECT', properties: {
      id: { type: 'STRING' }, topicId: { type: 'STRING' }, difficulty: { type: 'STRING', enum: [...DIFFICULTIES] },
      prompt: { type: 'STRING' }, scenario: { type: 'STRING' },
      options: { type: 'ARRAY', minItems: 4, maxItems: 4, items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, text: { type: 'STRING' } }, required: ['id', 'text'] } },
      correctOptionId: { type: 'STRING' }, explanation: { type: 'STRING' },
    }, required: ['id', 'topicId', 'difficulty', 'prompt', 'scenario', 'options', 'correctOptionId', 'explanation'] } },
  }, required: ['topicId', 'difficulty', 'questions'],
});

export const VERIFICATION_CRITERIA = [
  'markedAnswerIsCorrect', 'onlyOneDefensibleAnswer', 'explanationAccurate', 'adviceIsSafe',
  'topicRelevant', 'difficultyAppropriate', 'elderlyFriendly', 'malaysianContext',
] as const;

const verificationSchema = {
  type: 'OBJECT',
  properties: {
    questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      id: { type: 'STRING' },
      ...Object.fromEntries(VERIFICATION_CRITERIA.map((name) => [name, { type: 'BOOLEAN' }])),
      issue: { type: 'STRING' },
    }, required: ['id', ...VERIFICATION_CRITERIA, 'issue'] } },
  }, required: ['questions'],
};

export function buildVerificationPrompt(input: QuestionSetInput, questions: GeneratedQuestion[]): string {
  const items = questions.map((question) => ({
    id: question.id, scenario: question.scenario, prompt: question.prompt, options: question.options,
    markedCorrectOptionId: question.correctOptionId, explanation: question.explanation,
  }));
  return [
    'You are a strict cybersecurity education checker. Judge each multiple-choice question below, written for elderly Malaysian learners aged 60 and above.',
    `Topic: ${input.topicName} (${input.topicId}). Intended difficulty: ${input.difficulty}. ${DIFFICULTY_RUBRIC[input.difficulty]}`,
    `Judge against this vetted guidance:\n${bulletList(guidanceFor(input.topicId))}`,
    `Any of these recommended as the safe action is unsafe advice:\n${bulletList(UNSAFE_ADVICE_EXAMPLES)}`,
    'For every question return its id and true or false for: markedAnswerIsCorrect (the marked option is the safest correct answer), '
      + 'onlyOneDefensibleAnswer (no other option could reasonably be argued correct), explanationAccurate (the explanation is factually correct and matches the marked answer), '
      + 'adviceIsSafe (nothing in the question, options or explanation teaches unsafe or misleading advice), topicRelevant, difficultyAppropriate, '
      + 'elderlyFriendly (plain, respectful, short sentences), malaysianContext (a believable situation in Malaysia). Put a short reason in issue when anything is false, otherwise an empty string.',
    'When unsure, answer false.',
    `Questions:\n${JSON.stringify(items, null, 1)}`,
  ].join('\n\n');
}

export interface VerificationResult {
  passed: boolean;
  issues: string[];
}

/** Applies the checker's verdict. Missing, duplicated or unknown entries fail the set. */
export function evaluateVerification(value: unknown, questions: GeneratedQuestion[]): VerificationResult {
  if (!value || typeof value !== 'object' || !Array.isArray((value as Record<string, unknown>).questions)) {
    throw new QuestionGenerationError('invalid-output');
  }
  const verdicts = (value as { questions: unknown[] }).questions;
  const byId = new Map<string, Record<string, unknown>>();
  const issues: string[] = [];
  for (const raw of verdicts) {
    if (!raw || typeof raw !== 'object' || typeof (raw as Record<string, unknown>).id !== 'string') throw new QuestionGenerationError('invalid-output');
    const verdict = raw as Record<string, unknown>;
    if (byId.has(verdict.id as string)) issues.push(`Checker returned question ${verdict.id} more than once`);
    byId.set(verdict.id as string, verdict);
  }
  if (byId.size !== verdicts.length || verdicts.length !== questions.length) issues.push('Checker did not return exactly one verdict per question');
  questions.forEach((question, index) => {
    const verdict = byId.get(question.id);
    if (!verdict) {
      issues.push(`Question ${index + 1} was not checked`);
      return;
    }
    const failed = VERIFICATION_CRITERIA.filter((name) => verdict[name] !== true);
    if (failed.length) {
      const reason = typeof verdict.issue === 'string' && verdict.issue.trim() ? `: ${verdict.issue.trim().slice(0, 200)}` : '';
      issues.push(`Question ${index + 1} failed ${failed.join(', ')}${reason}`);
    }
  });
  return { passed: issues.length === 0, issues };
}

export type GeminiProvider = (prompt: string, schema: object, model: string, temperature: number) => Promise<string | undefined>;

/** HTTP statuses that mean the provider is temporarily overloaded, not that the request was wrong. */
export const BUSY_PROVIDER_STATUSES: readonly number[] = [500, 502, 503, 504];
const statusOf = (error: unknown) => (error as { status?: number; code?: number })?.status ?? (error as { code?: number })?.code;

export interface ProviderRetryOptions { retries?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> }

/**
 * Retries a provider call only while the provider reports it is busy (HTTP 500/502/503/504),
 * waiting between attempts. Any other error is returned immediately. One logical request
 * therefore costs at most 1 + retries provider calls.
 */
export async function withProviderRetry<T>(call: () => Promise<T>, options: ProviderRetryOptions = {}): Promise<T> {
  const retries = options.retries ?? 2;
  const delayMs = options.delayMs ?? 20_000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      const status = statusOf(error);
      if (attempt >= retries || typeof status !== 'number' || !BUSY_PROVIDER_STATUSES.includes(status)) throw error;
      await sleep(delayMs * (attempt + 1));
    }
  }
}

export function geminiProvider(apiKey: string): GeminiProvider {
  return async (prompt, schema, model, temperature) => {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 75_000 } });
    const response = await withProviderRetry(() => ai.models.generateContent({
      model,
      contents: prompt,
      config: { responseMimeType: 'application/json', responseSchema: schema, temperature },
    }));
    return response.text;
  };
}

function mapProviderError(error: unknown): QuestionGenerationError {
  if (error instanceof QuestionGenerationError) return error;
  const status = statusOf(error);
  const providerStatus = typeof status === 'number' && Number.isSafeInteger(status) ? status : undefined;
  if (status === 429) return new QuestionGenerationError('rate-limit', providerStatus);
  if (providerStatus !== undefined && BUSY_PROVIDER_STATUSES.includes(providerStatus)) return new QuestionGenerationError('busy', providerStatus);
  if ((error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError') return new QuestionGenerationError('timeout');
  return new QuestionGenerationError('provider-error', providerStatus);
}

export async function generateQuestions(input: QuestionSetInput, apiKey: string, provider?: GeminiProvider): Promise<GeneratedQuestion[]> {
  try {
    const request = provider ?? geminiProvider(apiKey);
    const text = await request(buildGenerationPrompt(input), generationSchemaFor(input.questionCount), GEMINI_MODEL, 0.7);
    if (!text) throw new QuestionGenerationError('invalid-output');
    return validateGeneratedText(text, input);
  } catch (error) {
    throw mapProviderError(error);
  }
}

/** Second, independent model request that judges the generated set. */
export async function verifyQuestions(input: QuestionSetInput, questions: GeneratedQuestion[], apiKey: string, provider?: GeminiProvider): Promise<VerificationResult> {
  try {
    const request = provider ?? geminiProvider(apiKey);
    const text = await request(buildVerificationPrompt(input, questions), verificationSchema, GEMINI_MODEL, 0);
    if (!text) throw new QuestionGenerationError('invalid-output');
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new QuestionGenerationError('invalid-output'); }
    return evaluateVerification(parsed, questions);
  } catch (error) {
    throw mapProviderError(error);
  }
}
