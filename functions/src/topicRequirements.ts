/**
 * Topic completion rule (AP1): a topic is complete when the learner has
 * completed every difficulty level that currently has a published activity.
 * requiredActivityIds therefore lists only published activities, ordered
 * Easy, Medium, Hard. Missing, failed, disabled or archived sets never block
 * completion. Archived activities stay valid history for learner records.
 */

type Data = Record<string, unknown>;

const DIFFICULTY_RANK: Record<string, number> = { easy: 0, beginner: 0, medium: 1, hard: 2 };

function difficultyRank(difficulty: unknown): number {
  if (difficulty === undefined || difficulty === null) return 0; // legacy starter sets are Easy
  return typeof difficulty === 'string' && difficulty in DIFFICULTY_RANK ? DIFFICULTY_RANK[difficulty] : 3;
}

/** Generated activity IDs for a topic. Stable: regeneration keeps the same ID. */
export function generatedActivityId(topicId: string, difficulty: string): string {
  return `ai-${topicId}-${difficulty}-v1`;
}

export function canonicalActivityIds(topicId: string): string[] {
  return ['easy', 'medium', 'hard'].map((difficulty) => generatedActivityId(topicId, difficulty));
}

/** Returns the published activities of a topic, ordered Easy, Medium, Hard. */
export function computeRequiredActivityIds(
  topicId: string,
  candidateIds: readonly unknown[],
  activities: ReadonlyMap<string, Data | undefined>,
): string[] {
  const unique = [...new Set(candidateIds.filter((id): id is string => typeof id === 'string'))];
  return unique
    .map((id, index) => ({ id, index, activity: activities.get(id) }))
    .filter(({ activity }) => activity?.topicId === topicId && activity.status === 'published')
    .sort((a, b) => difficultyRank(a.activity?.difficulty) - difficultyRank(b.activity?.difficulty) || a.index - b.index)
    .map(({ id }) => id);
}
