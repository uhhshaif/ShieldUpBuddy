import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { generateQuestions, validateGeneratedQuestions, verifyQuestions, GEMINI_MODEL, QUESTIONS_PER_SET, QuestionGenerationError, type GeminiProvider, type GeneratedQuestion, type QuestionSetInput } from './questionGeneration';
import { checkQuestionContent } from './contentChecks';
import { consumeGenerationRequest, refundGenerationRequest } from './questionGenerationLimit';
import { claimGenerationJob, publishGeneratedSet, recordGenerationFailure, releaseGenerationJob, QuestionSetConflict, type GeneratedSource } from './questionSetStore';
import type { GenerationRequest } from './generationRequest';
import { findSimilarQuestions, topUpCount, validExtensionSize, type ExistingQuestion } from './questionBank';
import { canonicalActivityIds, generatedActivityId } from './topicRequirements';
import { pickScenarioIdeas, shuffled } from './scenarioIdeas';

const stringIds = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id: unknown): id is string => typeof id === 'string') : []);

/**
 * The current and retired questions of this topic's three levels, used to keep new questions
 * different. Retired questions are included so a retelling that was removed cannot come back.
 */
async function existingTopicQuestions(db: Firestore, topicId: string): Promise<ExistingQuestion[]> {
  const activities = await Promise.all(canonicalActivityIds(topicId).map((id) => db.collection('activities').doc(id).get()));
  const ids = [...new Set(activities.flatMap((snapshot) => {
    const data = snapshot.data();
    return data && ['published', 'disabled'].includes(data.status) ? [...stringIds(data.questionIds), ...stringIds(data.retiredQuestionIds)] : [];
  }))];
  const snapshots = await Promise.all(ids.map((id) => db.collection('questions').doc(id).get()));
  return snapshots.flatMap((snapshot) => {
    const data = snapshot.data();
    return data && typeof data.scenario === 'string' && typeof data.prompt === 'string'
      ? [{ id: snapshot.id, difficulty: typeof data.difficulty === 'string' ? data.difficulty : 'unknown', scenario: data.scenario, prompt: data.prompt }] : [];
  });
}

const situationSummary = (question: ExistingQuestion) => {
  const text = `(${question.difficulty}) ${question.scenario.replace(/\s+/g, ' ').trim()}`;
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
};

/**
 * Generates, validates and (only if every check passes) publishes one set:
 * claim -> hourly limit -> Gemini generation -> structural checks ->
 * content checks -> independent AI answer check -> atomic publish.
 * Any failure is recorded on the set's job and nothing is published.
 */
export interface RunGenerationInput {
  uid: string;
  request: GenerationRequest;
  provider: GeminiProvider;
  source: GeneratedSource;
  /**
   * Questions written outside the app (source claude-authored) to add to a published level instead
   * of generating them. They go through the same structure, content and similarity checks and the
   * Gemini answer check; only the writing step is skipped.
   */
  authored?: unknown;
  now?: () => number;
}

export interface RunGenerationResult {
  status: 'published';
  activityId: string;
  topicId: string;
  difficulty: string;
  version: number;
  questionCount: number;
  addedQuestionCount: number;
  archivedActivityIds: string[];
}

const PROVIDER_MESSAGES: Record<QuestionGenerationError['code'], [HttpsError['code'], string]> = {
  'invalid-output': ['data-loss', 'The AI response was not a valid question set. Nothing was published.'],
  'provider-error': ['unavailable', 'The AI service could not complete the request. Nothing was published.'],
  'rate-limit': ['unavailable', 'The AI service is busy or its usage limit was reached. Wait before trying again.'],
  busy: ['unavailable', 'The AI service is temporarily overloaded. Nothing was published; try again shortly.'],
  timeout: ['deadline-exceeded', 'The AI service took too long. Nothing was published.'],
};

const TRANSIENT_CODES: ReadonlySet<string> = new Set(['busy', 'rate-limit', 'timeout']);

export async function runGenerationForSet(db: Firestore, input: RunGenerationInput): Promise<RunGenerationResult> {
  const now = input.now ?? Date.now;
  const { topicId, difficulty, regenerate } = input.request;
  const extend = input.request.extend === true;
  const topicSnapshot = await db.collection('topics').doc(topicId).get();
  const topic = topicSnapshot.data();
  if (!topicSnapshot.exists || topic?.active !== true) throw new HttpsError('not-found', 'This topic is not available.');
  if (typeof topic.title !== 'string' || !Array.isArray(topic.learningObjectives)) throw new HttpsError('failed-precondition', 'This topic is missing generation guidance.');

  // Read before claiming, so a read failure never leaves the set marked as generating.
  // When regenerating, the set's own current questions are being replaced, so they are not "taken".
  const ownActivityId = generatedActivityId(topicId, difficulty);
  const existing = (await existingTopicQuestions(db, topicId)).filter((item) => !(regenerate && item.id.startsWith(`${ownActivityId}-`)));
  const ownActivity = (await db.collection('activities').doc(ownActivityId).get()).data();
  const bankSize = stringIds(ownActivity?.questionIds).length;
  const authored = input.authored !== undefined;
  if (authored && (!extend || input.source !== 'claude-authored')) throw new HttpsError('invalid-argument', 'Authored questions can only be added to a published level.');
  const authoredCount = authored && Array.isArray((input.authored as { questions?: unknown })?.questions) ? (input.authored as { questions: unknown[] }).questions.length : 0;
  if (authored && !validExtensionSize(bankSize, authoredCount)) {
    throw new HttpsError('invalid-argument', `This level has ${bankSize} questions: add ${topUpCount(bankSize)} or ${topUpCount(bankSize) + QUESTIONS_PER_SET} so it ends on a whole set of five.`);
  }
  // Extending a bank adds a full set of five, or just enough to reach the next multiple of five after questions were retired.
  const questionCount = authored ? authoredCount : extend ? topUpCount(bankSize) : QUESTIONS_PER_SET;

  let claim;
  try {
    claim = await claimGenerationJob(db, { topicId, difficulty, uid: input.uid, regenerate, extend, now: now() });
  } catch (error) {
    if (error instanceof QuestionSetConflict) {
      const code = error.reason === 'in-progress' ? 'aborted' : error.reason === 'not-published' || error.reason === 'bank-full' ? 'failed-precondition' : 'already-exists';
      throw new HttpsError(code, error.message, { reason: error.reason });
    }
    throw error;
  }

  const requestStamp = now();
  if (!(await consumeGenerationRequest(db, input.uid, requestStamp))) {
    await releaseGenerationJob(db, claim.activityId, claim.previousJob);
    throw new HttpsError('resource-exhausted', 'The hourly question generation limit has been reached. Try again later.');
  }

  const fail = async (stage: Parameters<typeof recordGenerationFailure>[1]['stage'], code: string, issues: string[] = []) => {
    const state = await recordGenerationFailure(db, { activityId: claim.activityId, stage, code, issues, now: now(), transient: TRANSIENT_CODES.has(code) });
    return { state, issues };
  };
  // A busy, rate-limited or timed-out provider is not the set's fault: record it, return the hourly slot, and let the batch retry later.
  const providerFailure = async (stage: 'generation' | 'structure' | 'ai-check', error: QuestionGenerationError): Promise<never> => {
    await fail(stage, error.code, error.providerStatus ? [`provider HTTP status ${error.providerStatus}`] : []);
    if (TRANSIENT_CODES.has(error.code)) await refundGenerationRequest(db, input.uid, requestStamp);
    const [code, message] = PROVIDER_MESSAGES[error.code];
    throw new HttpsError(code, message, { stage, reason: error.code });
  };

  const setInput: QuestionSetInput = {
    topicId, topicName: topic.title, difficulty, questionCount,
    learningObjectives: topic.learningObjectives.filter((item: unknown): item is string => typeof item === 'string').slice(0, 10),
    learningGuide: [
      ...(Array.isArray(topic.educationalContent) ? topic.educationalContent : [])
        .filter((section: unknown) => section && typeof section === 'object')
        .map((section: { heading?: unknown; text?: unknown }) => [section.heading, section.text].filter((part) => typeof part === 'string').join(': '))
        .filter(Boolean),
      ...(Array.isArray(topic.keyTakeaways) ? topic.keyTakeaways.filter((item: unknown): item is string => typeof item === 'string') : []),
    ].slice(0, 20),
    // Shuffled so the newest set is not always last: the model tended to copy the final examples it read.
    avoidSituations: shuffled(existing).slice(0, 80).map(situationSummary),
    // One assigned idea per question, preferring ideas this level has not used yet (generation only).
    scenarioIdeas: authored ? [] : pickScenarioIdeas(topicId, difficulty, questionCount, stringIds(ownActivity?.usedScenarioIdeas)),
  };

  // Authored questions are checked for structure before anything is claimed or counted.
  let authoredQuestions: GeneratedQuestion[] | null = null;
  if (authored) {
    try {
      authoredQuestions = validateGeneratedQuestions(input.authored, setInput);
    } catch {
      await releaseGenerationJob(db, claim.activityId, claim.previousJob);
      await refundGenerationRequest(db, input.uid, requestStamp);
      throw new HttpsError('invalid-argument', 'The authored questions are not complete: each needs an id, topicId, difficulty, prompt, scenario, four distinct options, a correctOptionId and an explanation.');
    }
  }

  try {
    let questions = authoredQuestions;
    if (!questions) {
      try {
        questions = await generateQuestions(setInput, '', input.provider);
      } catch (error) {
        if (error instanceof QuestionGenerationError) await providerFailure(error.code === 'invalid-output' ? 'structure' : 'generation', error);
        throw error;
      }
    }

    const contentIssues = [...checkQuestionContent(questions), ...findSimilarQuestions(questions, existing)];
    if (contentIssues.length) {
      const { state } = await fail('content-checks', 'content-checks-failed', contentIssues);
      throw new HttpsError('data-loss', 'The generated set failed the automatic content checks. Nothing was published.', { stage: 'content-checks', issues: contentIssues, state });
    }

    let verdict;
    try {
      verdict = await verifyQuestions(setInput, questions, '', input.provider);
    } catch (error) {
      if (error instanceof QuestionGenerationError) await providerFailure('ai-check', error);
      throw error;
    }
    if (!verdict.passed) {
      const { state } = await fail('ai-check', 'ai-check-failed', verdict.issues);
      throw new HttpsError('data-loss', 'The automatic answer check rejected the set. Nothing was published.', { stage: 'ai-check', issues: verdict.issues, state });
    }

    const published = await publishGeneratedSet(db, {
      topicId, difficulty, questions, source: input.source, uid: input.uid, model: GEMINI_MODEL, regenerate, extend,
      scenarioIdeas: authored ? undefined : setInput.scenarioIdeas, now: now(),
    });
    return {
      status: 'published', activityId: published.activityId, topicId, difficulty, version: published.version,
      questionCount: published.questionIds.length, addedQuestionCount: published.addedQuestionIds.length,
      archivedActivityIds: published.archivedActivityIds,
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error instanceof QuestionSetConflict) {
      await fail('publish', error.reason);
      throw new HttpsError(error.reason === 'not-published' || error.reason === 'bank-full' ? 'failed-precondition' : 'already-exists', error.message, { reason: error.reason });
    }
    await fail('publish', 'internal');
    throw new HttpsError('internal', 'The question set could not be saved. Nothing was published.');
  }
}
