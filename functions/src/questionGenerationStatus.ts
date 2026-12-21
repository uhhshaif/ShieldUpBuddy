import { getFirestore } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { selectNextSet } from './questionGenerationBatch';
import { generationLimit, GENERATION_LIMITS_COLLECTION, GENERATION_WINDOW_MS, getNextGenerationSlotAt, getRemainingGenerationRequests } from './questionGenerationLimit';
import { buildGenerationCoverage } from './questionSetStore';
import { requireAdmin } from './adminAuth';

const db = getFirestore();

/** Admin only: status of all 21 generated sets and this account's hourly allowance. */
export const getQuestionGenerationStatus = onCall(async (request) => {
  const uid = requireAdmin(request.auth);
  const now = Date.now();
  const [coverage, limitSnapshot] = await Promise.all([
    buildGenerationCoverage(db, now),
    db.collection(GENERATION_LIMITS_COLLECTION).doc(uid).get(),
  ]);
  const timestamps = limitSnapshot.data()?.timestamps;
  return {
    coverage,
    nextSet: selectNextSet(coverage),
    remainingRequests: getRemainingGenerationRequests(timestamps, now),
    nextSlotAt: getNextGenerationSlotAt(timestamps, now),
    limit: generationLimit(),
    windowMs: GENERATION_WINDOW_MS,
  };
});
