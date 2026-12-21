import { REQUIRED_TOPIC_IDS } from './rewardPolicy';
import { DIFFICULTIES, type Difficulty } from './questionGeneration';

/**
 * Batch order: every Easy set first (replacing the starter sets), then Medium,
 * then Hard, each in the agreed topic order.
 */
export const GENERATION_ORDER: Array<{ topicId: string; difficulty: Difficulty }> = DIFFICULTIES.flatMap((difficulty) =>
  REQUIRED_TOPIC_IDS.map((topicId) => ({ topicId, difficulty })));

/** States the batch may (re)try. Published, disabled, archived, in-progress and parked sets are skipped. */
export const RETRYABLE_STATES = ['missing', 'failed', 'interrupted'] as const;

export interface BatchCoverageEntry {
  topicId: string;
  difficulty: string;
  activityId: string;
  state: string;
  /** Bank size (questions in the level). */
  questionCount?: number;
  /** Generation job state; 'needs-attention' or 'generating' stops bank growth for that level. */
  jobState?: string | null;
}

export function selectNextSet<T extends BatchCoverageEntry>(coverage: T[], skip: ReadonlySet<string> = new Set()): T | null {
  const byKey = new Map(coverage.map((entry) => [`${entry.topicId}/${entry.difficulty}`, entry]));
  for (const { topicId, difficulty } of GENERATION_ORDER) {
    const entry = byKey.get(`${topicId}/${difficulty}`);
    if (entry && !skip.has(entry.activityId) && (RETRYABLE_STATES as readonly string[]).includes(entry.state)) return entry;
  }
  return null;
}

const BLOCKED_JOB_STATES = ['needs-attention', 'generating'];
const canGrow = (entry: BatchCoverageEntry, bankSize: number) => entry.state === 'published' && (entry.questionCount ?? 0) < bankSize
  && !BLOCKED_JOB_STATES.includes(entry.jobState ?? '');

/**
 * Bank growth order: the smallest bank first, so every level gains variety before any level
 * is filled up; ties follow the difficulty order (all Easy, then Medium, then Hard).
 */
export function selectNextExtension<T extends BatchCoverageEntry>(coverage: T[], bankSize: number, skip: ReadonlySet<string> = new Set()): T | null {
  const rank = new Map(GENERATION_ORDER.map(({ topicId, difficulty }, index) => [`${topicId}/${difficulty}`, index]));
  const candidates = coverage.filter((entry) => !skip.has(entry.activityId) && canGrow(entry, bankSize));
  candidates.sort((a, b) => (a.questionCount ?? 0) - (b.questionCount ?? 0)
    || (rank.get(`${a.topicId}/${a.difficulty}`) ?? 99) - (rank.get(`${b.topicId}/${b.difficulty}`) ?? 99));
  return candidates[0] ?? null;
}

export interface BatchStatus<T extends BatchCoverageEntry = BatchCoverageEntry> {
  coverage: T[];
  remainingRequests: number;
  nextSlotAt: number | null;
}

export interface BatchError {
  code: string;
  message: string;
  details?: { stage?: string; reason?: string; issues?: string[]; state?: string };
}

export interface BatchDependencies<T extends BatchCoverageEntry> {
  getStatus: () => Promise<BatchStatus<T>>;
  /** A target whose state is 'published' is a bank extension (add five questions). */
  generate: (target: T) => Promise<{ activityId: string; version: number; questionCount?: number; addedQuestionCount?: number }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  log: (message: string) => void;
}

export interface BatchOptions {
  /** Wait for the hourly limit or provider busy periods instead of stopping. */
  wait: boolean;
  /** Stop after this many published sets (useful for a short trial run). */
  maxSets?: number;
  /** How long to back off when the AI provider reports it is busy. */
  providerBackoffMs?: number;
  maxTriesPerSet?: number;
  /** Pause between sets so requests are spread out ("little by little"). */
  gapMs?: number;
  /** After each provider-busy pause the gap grows (doubles) up to this value, so the run slows down further. */
  maxGapMs?: number;
  /** Give up waiting after this many pauses in one run (protects unattended runs). */
  maxPauses?: number;
  /** After every level is published, keep adding questions until each bank has this many. */
  bankSize?: number;
}

export interface BatchSummary {
  outcome: 'complete' | 'max-sets' | 'rate-limited' | 'provider-busy' | 'nothing-retryable' | 'too-many-pauses';
  published: string[];
  failed: Array<{ activityId: string; code: string; stage?: string; issues?: string[] }>;
  skipped: string[];
  resumeAt: number | null;
  remainingSets: number;
}

const toBatchError = (error: unknown): BatchError => {
  const value = error as { code?: unknown; message?: unknown; details?: unknown };
  return { code: typeof value?.code === 'string' ? value.code : 'unknown', message: typeof value?.message === 'string' ? value.message : String(error), details: (value?.details ?? undefined) as BatchError['details'] };
};

/**
 * Generates one set at a time until every set is published or the run must stop.
 * Each set is saved by the backend as soon as it passes, so stopping at any
 * point and running again resumes with the next unpublished set.
 */
export async function runBatch<T extends BatchCoverageEntry>(deps: BatchDependencies<T>, options: BatchOptions): Promise<BatchSummary> {
  const published: string[] = [];
  const failed: BatchSummary['failed'] = [];
  const skipped: string[] = [];
  // A set that fails is retried straight away (keeping strict difficulty order) up to this many times per run;
  // the server parks it as needs-attention after repeated content failures anyway.
  const maxTriesPerSet = options.maxTriesPerSet ?? 3;
  const tries = new Map<string, number>();
  const triedThisRun = new Set<string>();
  const baseBackoff = options.providerBackoffMs ?? 15 * 60 * 1000;
  let busyStreak = 0;
  let gap = options.gapMs ?? 0;
  const maxGap = options.maxGapMs ?? Math.max(gap, 10 * 60 * 1000);
  let lastRequestEnded: number | null = null;
  const maxPauses = options.maxPauses ?? 30;
  let pauses = 0;

  const finish = (outcome: BatchSummary['outcome'], status: BatchStatus<T>, resumeAt: number | null): BatchSummary => ({
    outcome, published, failed, skipped, resumeAt,
    remainingSets: status.coverage.filter((entry) => entry.state !== 'published' || (options.bankSize !== undefined && canGrow(entry, options.bankSize))).length,
  });
  const pause = async (until: number, reason: string, status: BatchStatus<T>, outcome: 'rate-limited' | 'provider-busy'): Promise<BatchSummary | null> => {
    if (!options.wait) return finish(outcome, status, until);
    if (++pauses > maxPauses) return finish('too-many-pauses', status, until);
    deps.log(`${reason} Waiting until ${new Date(until).toLocaleTimeString()} before continuing.`);
    await deps.sleep(Math.max(0, until - deps.now()) + 5_000);
    return null;
  };

  for (;;) {
    const status = await deps.getStatus();
    const banksDone = options.bankSize === undefined || !status.coverage.some((entry) => canGrow(entry, options.bankSize as number));
    if (status.coverage.every((entry) => entry.state === 'published') && banksDone) return finish('complete', status, null);
    if (options.maxSets !== undefined && published.length >= options.maxSets) return finish('max-sets', status, null);
    const target = selectNextSet(status.coverage, triedThisRun)
      ?? (options.bankSize !== undefined ? selectNextExtension(status.coverage, options.bankSize, triedThisRun) : null);
    if (!target) return finish('nothing-retryable', status, null);

    if (status.remainingRequests < 1) {
      const stop = await pause(status.nextSlotAt ?? deps.now() + 60_000, 'The hourly generation limit has been reached.', status, 'rate-limited');
      if (stop) return stop;
      continue;
    }

    if (gap > 0 && lastRequestEnded !== null) {
      const waitMs = lastRequestEnded + gap - deps.now();
      if (waitMs > 0) {
        deps.log(`Pacing: next set at ${new Date(lastRequestEnded + gap).toLocaleTimeString()}.`);
        await deps.sleep(waitMs);
      }
    }
    const extending = target.state === 'published';
    deps.log(extending
      ? `Adding questions to the ${target.difficulty} bank for ${target.topicId} (${target.activityId}, now ${target.questionCount ?? 0})...`
      : `Generating ${target.difficulty} set for ${target.topicId} (${target.activityId})...`);
    try {
      const result = await deps.generate(target);
      lastRequestEnded = deps.now();
      busyStreak = 0;
      tries.delete(target.activityId);
      published.push(result.activityId);
      deps.log(extending
        ? `Published ${result.addedQuestionCount ?? 5} more question(s) for ${result.activityId}: bank now has ${result.questionCount ?? '?'} (version ${result.version}).`
        : `Published ${result.activityId} (version ${result.version}).`);
    } catch (raw) {
      const error = toBatchError(raw);
      lastRequestEnded = deps.now();
      if (error.code === 'resource-exhausted') {
        const latest = await deps.getStatus();
        const stop = await pause(latest.nextSlotAt ?? deps.now() + 60_000, 'The hourly generation limit has been reached.', latest, 'rate-limited');
        if (stop) return stop;
        continue;
      }
      const attempts = (tries.get(target.activityId) ?? 0) + 1;
      tries.set(target.activityId, attempts);
      if (attempts >= maxTriesPerSet) triedThisRun.add(target.activityId);
      if (error.code === 'unavailable' && (error.details?.reason === 'rate-limit' || error.details?.reason === 'busy')) {
        tries.set(target.activityId, attempts - 1); // provider busy is not the set's fault: retry the same set after backing off
        triedThisRun.delete(target.activityId);
        // Escalating back-off (1x, 2x, then 3x the base wait) and a slower pace afterwards.
        busyStreak += 1;
        const backoff = Math.min(baseBackoff * busyStreak, baseBackoff * 3);
        if (gap > 0) gap = Math.min(gap * 2, maxGap);
        const stop = await pause(deps.now() + backoff, `The AI provider reported it is busy${gap > 0 ? ` (slowing to one set every ${Math.round(gap / 60000)} min)` : ''}.`, status, 'provider-busy');
        if (stop) return stop;
        continue;
      }
      if (error.code === 'already-exists' || error.code === 'aborted') {
        triedThisRun.add(target.activityId);
        skipped.push(target.activityId);
        deps.log(`Skipped ${target.activityId}: ${error.message}`);
        continue;
      }
      failed.push({ activityId: target.activityId, code: error.code, stage: error.details?.stage, issues: error.details?.issues });
      deps.log(`Not published ${target.activityId}: ${error.message}${error.details?.issues?.length ? `\n  - ${error.details.issues.join('\n  - ')}` : ''}`);
    }
  }
}
