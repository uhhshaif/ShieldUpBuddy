import type { Firestore } from 'firebase-admin/firestore';

/** Default: at most three set-generation requests per account in any rolling hour. */
export const GENERATION_LIMIT = 3;
/** Highest value the local QUESTION_GENERATION_LIMIT override may set. */
export const MAX_GENERATION_LIMIT = 20;

/**
 * The active hourly limit. QUESTION_GENERATION_LIMIT (backend environment only,
 * e.g. functions/.env.demo-shieldupbuddy) may raise it for a supervised local
 * generation run; anything missing or invalid falls back to the default of 3.
 */
export function generationLimit(env: Record<string, string | undefined> = process.env): number {
  const value = Number(env.QUESTION_GENERATION_LIMIT);
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_GENERATION_LIMIT ? value : GENERATION_LIMIT;
}
export const GENERATION_WINDOW_MS = 60 * 60 * 1000;
export const GENERATION_LIMITS_COLLECTION = 'questionGenerationLimits';

export function getRecentGenerationTimestamps(value: unknown, now = Date.now()): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((stamp): stamp is number => Number.isSafeInteger(stamp) && stamp > now - GENERATION_WINDOW_MS);
}

export function getRemainingGenerationRequests(value: unknown, now = Date.now()): number {
  return Math.max(0, generationLimit() - getRecentGenerationTimestamps(value, now).length);
}

/** When the next request becomes available, or null if one is available now. */
export function getNextGenerationSlotAt(value: unknown, now = Date.now()): number | null {
  const recent = getRecentGenerationTimestamps(value, now).sort((a, b) => a - b);
  const limit = generationLimit();
  if (recent.length < limit) return null;
  return recent[recent.length - limit] + GENERATION_WINDOW_MS;
}

/** Records one request in a transaction. Returns false when the hourly limit is reached. */
export async function consumeGenerationRequest(db: Firestore, uid: string, now = Date.now()): Promise<boolean> {
  const ref = db.collection(GENERATION_LIMITS_COLLECTION).doc(uid);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const recent = getRecentGenerationTimestamps(snapshot.data()?.timestamps, now);
    if (recent.length >= generationLimit()) return false;
    transaction.set(ref, { timestamps: [...recent, now] });
    return true;
  });
}

/**
 * Gives back one recorded request (matched by its timestamp) when the provider was busy,
 * rate-limited or timed out, so temporary provider problems do not use up the hourly limit.
 */
export async function refundGenerationRequest(db: Firestore, uid: string, stamp: number): Promise<void> {
  const ref = db.collection(GENERATION_LIMITS_COLLECTION).doc(uid);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const timestamps = Array.isArray(snapshot.data()?.timestamps) ? [...snapshot.data()!.timestamps] : [];
    const index = timestamps.lastIndexOf(stamp);
    if (index < 0) return;
    timestamps.splice(index, 1);
    transaction.set(ref, { timestamps });
  });
}
