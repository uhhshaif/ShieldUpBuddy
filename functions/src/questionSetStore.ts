import { FieldValue, type DocumentSnapshot, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { REQUIRED_TOPIC_IDS } from './rewardPolicy';
import { DIFFICULTIES, QUESTIONS_PER_SET, validateGeneratedQuestions, type Difficulty, type GeneratedQuestion } from './questionGeneration';
import { checkQuestionContent } from './contentChecks';
import { computeRequiredActivityIds, generatedActivityId } from './topicRequirements';
import { MAX_BANK_SIZE, planRetirement, topUpCount, validExtensionSize } from './questionBank';

/**
 * Persistence for automatically generated question sets.
 *
 * Collections written here:
 *  - activities, questions, questionAnswers: learner content (answers stay private)
 *  - topics.requiredActivityIds: recomputed from published activities only
 *  - questionSetJobs: generation status and errors (admin only, denied to clients)
 *  - questionSetAdminLog: record of admin actions (admin only, denied to clients)
 *
 * Learner records (users, progress, attempts, attemptDetails, userBadges) are
 * never read for update, written or deleted. Nothing here deletes documents:
 * replaced or retired content is archived so learner history stays valid.
 * Retired questions leave a level's bank but their documents stay, listed in
 * activity.retiredQuestionIds so new questions are kept different from them.
 */

type Data = Record<string, unknown>;

export const JOBS_COLLECTION = 'questionSetJobs';
export const ADMIN_LOG_COLLECTION = 'questionSetAdminLog';
export const GENERATION_LEASE_MS = 5 * 60 * 1000;
export const MAX_CONSECUTIVE_FAILURES = 3;
/**
 * Where a question came from. gemini-generated: written by Gemini in the app's pipeline;
 * mock-generated: test fixtures; claude-authored: written outside the app by the Claude AI
 * assistant and added by an administrator through the same checks and the Gemini answer check.
 */
export const GENERATED_SOURCES = ['gemini-generated', 'mock-generated', 'claude-authored'] as const;
export type GeneratedSource = (typeof GENERATED_SOURCES)[number];
const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };
const LEGACY_EASY = new Set([undefined, null, 'beginner', 'easy']);

export type SetState = 'missing' | 'generating' | 'interrupted' | 'failed' | 'needs-attention' | 'published' | 'disabled' | 'archived';

/** Thrown when a set must not be (re)generated; mapped to already-exists / aborted by the callable. */
export class QuestionSetConflict extends Error {
  constructor(readonly reason: 'published' | 'disabled' | 'archived' | 'in-progress' | 'needs-attention' | 'not-published' | 'bank-full', message: string) {
    super(message);
  }
}

export class QuestionSetAdminError extends Error {
  constructor(message: string, readonly issues: string[] = []) {
    super(message);
  }
}

const titleFor = (difficulty: Difficulty) => `${difficulty[0].toUpperCase()}${difficulty.slice(1)} practice questions`;
const jobRef = (db: Firestore, activityId: string) => db.collection(JOBS_COLLECTION).doc(activityId);

export function deriveSetState(activity: Data | undefined, job: Data | undefined, now: number): SetState {
  if (activity?.status === 'published') return 'published';
  if (activity?.status === 'disabled') return 'disabled';
  if (activity?.status === 'archived') return 'archived';
  if (job?.state === 'generating') return typeof job.leaseExpiresAt === 'number' && job.leaseExpiresAt > now ? 'generating' : 'interrupted';
  if (job?.state === 'failed') return 'failed';
  if (job?.state === 'needs-attention') return 'needs-attention';
  return 'missing';
}

export interface ClaimInput {
  topicId: string;
  difficulty: Difficulty;
  uid: string;
  regenerate: boolean;
  /** Grow an already published level's bank instead of creating or replacing it. */
  extend?: boolean;
  now: number;
}

/** Marks a set as generating (with a lease) so concurrent or repeated runs cannot duplicate it. */
export async function claimGenerationJob(db: Firestore, input: ClaimInput): Promise<{ activityId: string; previousJob: Data | null }> {
  const activityId = generatedActivityId(input.topicId, input.difficulty);
  const activityRef = db.collection('activities').doc(activityId);
  return db.runTransaction(async (transaction) => {
    const [activitySnapshot, jobSnapshot] = await Promise.all([transaction.get(activityRef), transaction.get(jobRef(db, activityId))]);
    const job = jobSnapshot.data();
    const activity = activitySnapshot.data();
    const state = deriveSetState(activity, job, input.now);
    const leaseActive = job?.state === 'generating' && typeof job.leaseExpiresAt === 'number' && job.leaseExpiresAt > input.now;
    if (state === 'generating' || leaseActive) throw new QuestionSetConflict('in-progress', 'This set is already being generated. Try again in a few minutes.');
    if (input.extend) {
      if (state !== 'published') throw new QuestionSetConflict('not-published', 'Only a published level can get more questions.');
      if (job?.state === 'needs-attention') {
        throw new QuestionSetConflict('needs-attention', 'Adding questions to this level failed validation repeatedly. An administrator must reset it.');
      }
      const bankSize = Array.isArray(activity?.questionIds) ? activity.questionIds.length : 0;
      if (bankSize + topUpCount(bankSize) > MAX_BANK_SIZE) throw new QuestionSetConflict('bank-full', `This level already has ${bankSize} questions (limit ${MAX_BANK_SIZE}).`);
    } else if (!input.regenerate) {
      if (state === 'published' || state === 'disabled' || state === 'archived') {
        throw new QuestionSetConflict(state, `This set is already ${state}. Use regenerate to replace it.`);
      }
      if (state === 'needs-attention') {
        throw new QuestionSetConflict('needs-attention', 'This set failed validation repeatedly. An administrator must reset or regenerate it.');
      }
    }
    transaction.set(jobRef(db, activityId), {
      topicId: input.topicId, difficulty: input.difficulty, activityId,
      state: 'generating', leaseExpiresAt: input.now + GENERATION_LEASE_MS, lastAttemptAt: input.now,
      attempts: (typeof job?.attempts === 'number' ? job.attempts : 0) + 1,
      consecutiveFailures: typeof job?.consecutiveFailures === 'number' ? job.consecutiveFailures : 0,
      lastError: job?.lastError ?? null, requestedBy: input.uid, regenerate: input.regenerate, extend: input.extend === true,
      version: typeof job?.version === 'number' ? job.version : null,
      publishedAt: job?.publishedAt ?? null,
    });
    return { activityId, previousJob: job ?? null };
  });
}

/** Restores the job record when a claimed request did not run (for example the hourly limit was reached). */
export async function releaseGenerationJob(db: Firestore, activityId: string, previousJob: Data | null): Promise<void> {
  if (previousJob) await jobRef(db, activityId).set(previousJob);
  else await jobRef(db, activityId).delete();
}

export interface FailureInput {
  activityId: string;
  stage: 'generation' | 'structure' | 'content-checks' | 'ai-check' | 'publish';
  code: string;
  issues?: string[];
  now: number;
  /** The provider was busy or rate-limited: not the content's fault, so it does not count toward needs-attention. */
  transient?: boolean;
}

/** Records a failed attempt. Nothing is published; repeated failures park the set for an admin. */
export async function recordGenerationFailure(db: Firestore, input: FailureInput): Promise<SetState> {
  return db.runTransaction(async (transaction) => {
    const ref = jobRef(db, input.activityId);
    const job = (await transaction.get(ref)).data() ?? {};
    const previousFailures = typeof job.consecutiveFailures === 'number' ? job.consecutiveFailures : 0;
    const consecutiveFailures = input.transient ? previousFailures : previousFailures + 1;
    const state = consecutiveFailures >= MAX_CONSECUTIVE_FAILURES ? 'needs-attention' : 'failed';
    transaction.set(ref, {
      ...job, state, leaseExpiresAt: null, consecutiveFailures,
      lastError: { stage: input.stage, code: input.code, issues: (input.issues ?? []).slice(0, 20), at: input.now },
    });
    return state;
  });
}

async function topicActivities(transaction: Transaction, db: Firestore, topicId: string) {
  const snapshot = await transaction.get(db.collection('activities').where('topicId', '==', topicId));
  return new Map<string, Data | undefined>(snapshot.docs.map((doc) => [doc.id, doc.data()]));
}

function recomputeRequirements(topicId: string, topic: Data, activities: Map<string, Data | undefined>): string[] {
  const current = Array.isArray(topic.requiredActivityIds) ? topic.requiredActivityIds : [];
  return computeRequiredActivityIds(topicId, [...current, ...activities.keys()], activities);
}

export interface PublishInput {
  topicId: string;
  difficulty: Difficulty;
  questions: GeneratedQuestion[];
  source: GeneratedSource;
  uid: string;
  model: string;
  regenerate: boolean;
  /** Append the questions to the published bank (same activity ID, previous questions kept). */
  extend?: boolean;
  /** The ideas assigned to these questions; recorded so later sets of this level use different ones. */
  scenarioIdeas?: string[];
  now: number;
}

export interface PublishResult {
  activityId: string;
  version: number;
  questionIds: string[];
  /** The question IDs written by this publish (the whole set, or the newly added ones when extending). */
  addedQuestionIds: string[];
  requiredActivityIds: string[];
  archivedActivityIds: string[];
}

/**
 * Publishes a validated set in one transaction: questions, private answer keys,
 * the activity, recomputed topic requirements, archived legacy Easy sets and
 * the job status. Regeneration keeps the activity ID and writes new question
 * documents, so learners' saved scores stay linked and no completion bonus repeats.
 */
export async function publishGeneratedSet(db: Firestore, input: PublishInput): Promise<PublishResult> {
  if (!input.extend && input.questions.length !== QUESTIONS_PER_SET) throw new QuestionSetAdminError(`A set must have exactly ${QUESTIONS_PER_SET} questions.`);
  const usedIdeas = input.scenarioIdeas?.length ? { usedScenarioIdeas: FieldValue.arrayUnion(...input.scenarioIdeas) } : {};
  const activityId = generatedActivityId(input.topicId, input.difficulty);
  const activityRef = db.collection('activities').doc(activityId);
  const topicRef = db.collection('topics').doc(input.topicId);
  return db.runTransaction(async (transaction) => {
    const [activitySnapshot, topicSnapshot, activities] = await Promise.all([
      transaction.get(activityRef), transaction.get(topicRef), topicActivities(transaction, db, input.topicId),
    ]);
    if (!topicSnapshot.exists || topicSnapshot.data()?.active !== true) throw new QuestionSetAdminError(`Topic ${input.topicId} is missing or inactive.`);
    const existing = activitySnapshot.data();
    if (input.extend) {
      if (existing?.status !== 'published' || !Array.isArray(existing.questionIds)) throw new QuestionSetConflict('not-published', 'Only a published level can get more questions.');
      const bank = existing.questionIds.filter((id): id is string => typeof id === 'string');
      if (bank.length + input.questions.length > MAX_BANK_SIZE) throw new QuestionSetConflict('bank-full', `This level's bank is full (limit ${MAX_BANK_SIZE}).`);
      // The bank may have changed since generation started (for example questions were retired): keep sets aligned to fives.
      if (!validExtensionSize(bank.length, input.questions.length)) {
        throw new QuestionSetAdminError(`This level has ${bank.length} questions, so it needs ${topUpCount(bank.length)} (or ${topUpCount(bank.length) + QUESTIONS_PER_SET}) new questions, not ${input.questions.length}. Nothing was published.`);
      }
      const version = (typeof existing.version === 'number' ? existing.version : 0) + 1;
      const addedQuestionIds = input.questions.map((_, index) => `${activityId}-r${version}-q${bank.length + index + 1}`);
      input.questions.forEach((question, index) => {
        transaction.set(db.collection('questions').doc(addedQuestionIds[index]), {
          activityId, topicId: input.topicId, difficulty: input.difficulty, order: bank.length + index + 1, source: input.source,
          prompt: question.prompt, scenario: question.scenario, options: question.options, explanation: question.explanation,
        });
        transaction.set(db.collection('questionAnswers').doc(addedQuestionIds[index]), { correctOptionId: question.correctOptionId });
      });
      const questionIds = [...bank, ...addedQuestionIds];
      // Existing questions, the activity ID and every learner record stay as they are.
      transaction.update(activityRef, {
        questionIds, questionCount: questionIds.length, questionsPerAttempt: QUESTIONS_PER_SET, version,
        generationModel: input.model, bankExtendedAt: FieldValue.serverTimestamp(), ...usedIdeas,
        questionSources: FieldValue.arrayUnion(input.source),
      });
      activities.set(activityId, { ...existing, questionIds });
      const requiredActivityIds = recomputeRequirements(input.topicId, topicSnapshot.data() ?? {}, activities);
      transaction.update(topicRef, { requiredActivityIds });
      transaction.set(jobRef(db, activityId), {
        topicId: input.topicId, difficulty: input.difficulty, activityId, state: 'published', leaseExpiresAt: null,
        consecutiveFailures: 0, lastError: null, version, publishedAt: input.now, requestedBy: input.uid, extend: true,
      }, { merge: true });
      return { activityId, version, questionIds, addedQuestionIds, requiredActivityIds, archivedActivityIds: [] };
    }
    if (existing?.status === 'published' && !input.regenerate) throw new QuestionSetConflict('published', 'This set was published by another request.');

    const version = (typeof existing?.version === 'number' ? existing.version : 0) + 1;
    const questionIds = input.questions.map((_, index) => `${activityId}-r${version}-q${index + 1}`);
    input.questions.forEach((question, index) => {
      transaction.set(db.collection('questions').doc(questionIds[index]), {
        activityId, topicId: input.topicId, difficulty: input.difficulty, order: index + 1, source: input.source,
        prompt: question.prompt, scenario: question.scenario, options: question.options, explanation: question.explanation,
      });
      transaction.set(db.collection('questionAnswers').doc(questionIds[index]), { correctOptionId: question.correctOptionId });
    });
    const activity: Data = {
      topicId: input.topicId, type: 'scenario-quiz', difficulty: input.difficulty, order: DIFFICULTY_ORDER[input.difficulty],
      title: titleFor(input.difficulty), status: 'published', source: input.source, generationModel: input.model,
      generatedBy: input.uid, questionIds, questionCount: questionIds.length, questionsPerAttempt: QUESTIONS_PER_SET, version,
      validation: { structure: 'passed', contentChecks: 'passed', aiCheck: 'passed' },
      createdAt: existing?.createdAt ?? FieldValue.serverTimestamp(), publishedAt: FieldValue.serverTimestamp(), ...usedIdeas,
      ...(existing ? { previousQuestionIds: existing.questionIds ?? [], regeneratedAt: FieldValue.serverTimestamp() } : {}),
    };
    transaction.set(activityRef, activity);
    activities.set(activityId, activity);

    // Replace hand-written Easy starter sets: archive (never delete) so learner history stays valid.
    const archivedActivityIds: string[] = [];
    if (input.difficulty === 'easy') {
      for (const [id, data] of activities) {
        if (id === activityId || data?.status !== 'published' || !LEGACY_EASY.has(data.difficulty as string | undefined)) continue;
        transaction.update(db.collection('activities').doc(id), {
          status: 'archived', archivedAt: FieldValue.serverTimestamp(), archivedReason: 'replaced-by-generated-easy-set', replacedBy: activityId,
        });
        activities.set(id, { ...data, status: 'archived' });
        archivedActivityIds.push(id);
      }
    }
    const requiredActivityIds = recomputeRequirements(input.topicId, topicSnapshot.data() ?? {}, activities);
    transaction.update(topicRef, { requiredActivityIds });
    transaction.set(jobRef(db, activityId), {
      topicId: input.topicId, difficulty: input.difficulty, activityId, state: 'published', leaseExpiresAt: null,
      consecutiveFailures: 0, lastError: null, version, publishedAt: input.now, requestedBy: input.uid,
    }, { merge: true });
    return { activityId, version, questionIds, addedQuestionIds: questionIds, requiredActivityIds, archivedActivityIds };
  });
}

// ---------------------------------------------------------------- admin tools

async function readStoredSet(transaction: Transaction, db: Firestore, activity: Data): Promise<Array<{ id: string; question: Data; answer: Data }>> {
  const ids = Array.isArray(activity.questionIds) ? activity.questionIds.filter((id): id is string => typeof id === 'string') : [];
  const docs = await Promise.all(ids.flatMap((id) => [transaction.get(db.collection('questions').doc(id)), transaction.get(db.collection('questionAnswers').doc(id))]));
  return ids.map((id, index) => ({ id, question: (docs[index * 2] as DocumentSnapshot).data() ?? {}, answer: (docs[index * 2 + 1] as DocumentSnapshot).data() ?? {} }));
}

/** Re-runs the structural and content checks on a stored or corrected set. */
export function validateStoredSet(topicId: string, difficulty: Difficulty, stored: Array<{ id: string; question: Data; answer: Data }>): string[] {
  const candidate = {
    topicId, difficulty,
    questions: stored.map(({ id, question, answer }) => ({
      id, topicId, difficulty, prompt: question.prompt, scenario: question.scenario,
      options: question.options, explanation: question.explanation, correctOptionId: answer.correctOptionId,
    })),
  };
  const sizeIssue = `A level must have ${QUESTIONS_PER_SET} to ${MAX_BANK_SIZE} complete questions, each with four distinct options and a valid answer.`;
  if (stored.length < QUESTIONS_PER_SET || stored.length > MAX_BANK_SIZE) return [sizeIssue];
  let questions: GeneratedQuestion[];
  try {
    questions = validateGeneratedQuestions(candidate, { topicId, topicName: topicId, difficulty, questionCount: stored.length, learningObjectives: [] });
  } catch {
    return [sizeIssue];
  }
  // In a bank, short prompts such as "What should she do?" may repeat; repeated scenarios are still rejected.
  return checkQuestionContent(questions, { allowRepeatedPrompts: stored.length > QUESTIONS_PER_SET });
}

function requireGeneratedActivity(activityId: string, activity: Data | undefined): asserts activity is Data {
  if (!activity) throw new QuestionSetAdminError(`Activity ${activityId} does not exist.`);
  if (!REQUIRED_TOPIC_IDS.includes(activity.topicId as (typeof REQUIRED_TOPIC_IDS)[number])) throw new QuestionSetAdminError(`Activity ${activityId} is not linked to a learning topic.`);
  if (!GENERATED_SOURCES.includes(activity.source as GeneratedSource) || !DIFFICULTIES.includes(activity.difficulty as Difficulty)) {
    throw new QuestionSetAdminError(`Activity ${activityId} is not a generated set; only generated sets can be managed with this tool.`);
  }
}

/** Disables, archives or restores (re-publishes) a generated set and recomputes topic requirements. */
export async function setQuestionSetStatus(db: Firestore, activityId: string, status: 'published' | 'disabled' | 'archived', reason: string, now = Date.now()) {
  if (!reason.trim()) throw new QuestionSetAdminError('Give a short reason for the change.');
  return db.runTransaction(async (transaction) => {
    const activityRef = db.collection('activities').doc(activityId);
    const activity = (await transaction.get(activityRef)).data();
    requireGeneratedActivity(activityId, activity);
    const topicId = activity.topicId as string;
    const topicRef = db.collection('topics').doc(topicId);
    const [topicSnapshot, activities, stored] = await Promise.all([
      transaction.get(topicRef), topicActivities(transaction, db, topicId),
      status === 'published' ? readStoredSet(transaction, db, activity) : Promise.resolve([]),
    ]);
    if (status === 'published') {
      const issues = validateStoredSet(topicId, activity.difficulty as Difficulty, stored);
      if (issues.length) throw new QuestionSetAdminError('This set cannot be restored until it passes validation.', issues);
    }
    const previousStatus = activity.status;
    const changes: Data = { status, statusChangedAt: FieldValue.serverTimestamp(), statusReason: reason.trim() };
    transaction.update(activityRef, changes);
    activities.set(activityId, { ...activity, status });
    const requiredActivityIds = recomputeRequirements(topicId, topicSnapshot.data() ?? {}, activities);
    transaction.update(topicRef, { requiredActivityIds });
    transaction.set(jobRef(db, activityId), { state: status, leaseExpiresAt: null }, { merge: true });
    transaction.set(db.collection(ADMIN_LOG_COLLECTION).doc(), { action: `status:${status}`, activityId, previousStatus, reason: reason.trim(), at: now });
    return { activityId, previousStatus, status, requiredActivityIds };
  });
}

export interface QuestionCorrection {
  prompt?: string;
  scenario?: string;
  explanation?: string;
  options?: Array<{ id: string; text: string }>;
  correctOptionId?: string;
}

/** Corrects one question. The whole set is re-validated; nothing is written if any check fails. */
export async function correctQuestion(db: Firestore, questionId: string, correction: QuestionCorrection, reason: string, now = Date.now()) {
  if (!reason.trim()) throw new QuestionSetAdminError('Give a short reason for the correction.');
  const allowed = ['prompt', 'scenario', 'explanation', 'options', 'correctOptionId'];
  if (Object.keys(correction).some((key) => !allowed.includes(key)) || Object.keys(correction).length === 0) {
    throw new QuestionSetAdminError(`Only ${allowed.join(', ')} can be corrected.`);
  }
  return db.runTransaction(async (transaction) => {
    const question = (await transaction.get(db.collection('questions').doc(questionId))).data();
    if (!question || typeof question.activityId !== 'string') throw new QuestionSetAdminError(`Question ${questionId} does not exist.`);
    const activityRef = db.collection('activities').doc(question.activityId);
    const activity = (await transaction.get(activityRef)).data();
    requireGeneratedActivity(question.activityId, activity);
    const stored = await readStoredSet(transaction, db, activity);
    const target = stored.find((item) => item.id === questionId);
    if (!target) throw new QuestionSetAdminError(`Question ${questionId} is not part of the current version of its set.`);
    const { correctOptionId, ...questionChanges } = correction;
    const before = { question: target.question, answer: target.answer };
    target.question = { ...target.question, ...questionChanges };
    if (correctOptionId !== undefined) target.answer = { correctOptionId };
    const issues = validateStoredSet(activity.topicId as string, activity.difficulty as Difficulty, stored);
    if (issues.length) throw new QuestionSetAdminError('The correction was not saved because the set would fail validation.', issues);
    if (Object.keys(questionChanges).length) transaction.update(db.collection('questions').doc(questionId), questionChanges);
    if (correctOptionId !== undefined) transaction.set(db.collection('questionAnswers').doc(questionId), { correctOptionId });
    transaction.update(activityRef, {
      correctionCount: (typeof activity.correctionCount === 'number' ? activity.correctionCount : 0) + 1, correctedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(db.collection(ADMIN_LOG_COLLECTION).doc(), {
      action: 'correct-question', activityId: question.activityId, questionId, reason: reason.trim(), at: now,
      before, after: { question: target.question, answer: target.answer },
    });
    return { activityId: question.activityId, questionId };
  });
}

/**
 * Retires questions from a published level's bank (for example retellings of other questions).
 * Only activity.questionIds changes: the question documents, answer keys, the activity ID and all
 * learner records stay, and the retired IDs are listed so new questions avoid repeating them.
 * The batch then tops the bank up again. A learner whose current attempt included a retired
 * question is asked to start the level again; saved scores and completions are unaffected.
 */
export async function retireQuestions(db: Firestore, activityId: string, questionIds: string[], reason: string, now = Date.now()) {
  if (!reason.trim()) throw new QuestionSetAdminError('Give a short reason for retiring the questions.');
  return db.runTransaction(async (transaction) => {
    const activityRef = db.collection('activities').doc(activityId);
    const [activitySnapshot, jobSnapshot] = await Promise.all([transaction.get(activityRef), transaction.get(jobRef(db, activityId))]);
    const activity = activitySnapshot.data();
    requireGeneratedActivity(activityId, activity);
    if (activity.status !== 'published') throw new QuestionSetAdminError(`Only a published level can have questions retired (this one is ${activity.status}).`);
    const job = jobSnapshot.data();
    if (job?.state === 'generating' && typeof job.leaseExpiresAt === 'number' && job.leaseExpiresAt > now) {
      throw new QuestionSetAdminError('Questions are being generated for this level right now. Try again when that finishes.');
    }
    const bank = Array.isArray(activity.questionIds) ? activity.questionIds.filter((id): id is string => typeof id === 'string') : [];
    const plan = planRetirement(bank, questionIds);
    if (plan.problems.length) throw new QuestionSetAdminError('Nothing was retired.', plan.problems);
    transaction.update(activityRef, {
      questionIds: plan.remaining, questionCount: plan.remaining.length,
      retiredQuestionIds: FieldValue.arrayUnion(...plan.retired), questionsRetiredAt: FieldValue.serverTimestamp(),
    });
    transaction.set(db.collection(ADMIN_LOG_COLLECTION).doc(), {
      action: 'retire-questions', activityId, questionIds: plan.retired, remaining: plan.remaining.length, reason: reason.trim(), at: now,
    });
    return { activityId, retired: plan.retired, remaining: plan.remaining.length };
  });
}

/** Clears a parked (needs-attention) set so the batch will try it again. */
export async function resetGenerationJob(db: Firestore, activityId: string, now = Date.now()) {
  return db.runTransaction(async (transaction) => {
    const ref = jobRef(db, activityId);
    const job = (await transaction.get(ref)).data();
    if (!job) throw new QuestionSetAdminError(`No generation record exists for ${activityId}.`);
    if (job.state !== 'needs-attention' && job.state !== 'failed') throw new QuestionSetAdminError(`Only failed or parked sets can be reset (current state: ${job.state}).`);
    transaction.update(ref, { state: 'failed', consecutiveFailures: 0 });
    transaction.set(db.collection(ADMIN_LOG_COLLECTION).doc(), { action: 'reset-job', activityId, at: now });
  });
}

// ---------------------------------------------------------------- coverage

export interface CoverageEntry {
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  activityId: string;
  state: SetState;
  questionCount: number;
  version: number | null;
  /** Questions shown per attempt (the bank is questionCount). */
  questionsPerAttempt: number;
  /** Raw generation job state with the lease resolved; for a published level this tracks bank growth. */
  jobState: string | null;
  attempts: number;
  consecutiveFailures: number;
  lastError: { stage: string; code: string; issues: string[]; at: number } | null;
}

export async function buildGenerationCoverage(db: Firestore, now = Date.now()): Promise<CoverageEntry[]> {
  const ids = REQUIRED_TOPIC_IDS.flatMap((topicId) => DIFFICULTIES.map((difficulty) => ({ topicId, difficulty, activityId: generatedActivityId(topicId, difficulty) })));
  const [topics, activities, jobs] = await Promise.all([
    Promise.all(REQUIRED_TOPIC_IDS.map((topicId) => db.collection('topics').doc(topicId).get())),
    Promise.all(ids.map(({ activityId }) => db.collection('activities').doc(activityId).get())),
    Promise.all(ids.map(({ activityId }) => jobRef(db, activityId).get())),
  ]);
  const titles = new Map(topics.map((snapshot) => [snapshot.id, typeof snapshot.data()?.title === 'string' ? snapshot.data()?.title as string : snapshot.id]));
  return ids.map(({ topicId, difficulty, activityId }, index) => {
    const activity = activities[index].data();
    const job = jobs[index].data();
    return {
      topicId, topicTitle: titles.get(topicId) ?? topicId, difficulty, activityId,
      state: deriveSetState(activity, job, now),
      questionCount: Array.isArray(activity?.questionIds) ? activity.questionIds.length : 0,
      version: typeof activity?.version === 'number' ? activity.version : null,
      questionsPerAttempt: Number.isSafeInteger(activity?.questionsPerAttempt) ? activity?.questionsPerAttempt as number
        : Array.isArray(activity?.questionIds) ? activity.questionIds.length : 0,
      jobState: job?.state === 'generating'
        ? (typeof job.leaseExpiresAt === 'number' && job.leaseExpiresAt > now ? 'generating' : 'interrupted')
        : typeof job?.state === 'string' ? job.state : null,
      attempts: typeof job?.attempts === 'number' ? job.attempts : 0,
      consecutiveFailures: typeof job?.consecutiveFailures === 'number' ? job.consecutiveFailures : 0,
      lastError: (job?.lastError as CoverageEntry['lastError']) ?? null,
    };
  });
}
