/**
 * In-app rewards learners can redeem with points. The backend copy is
 * authoritative for prices; the React app keeps display details (names, art)
 * for the same IDs, and a unit test checks both lists match. Simple colour
 * styles (100) change the accent colour; premium styles (200) also change the
 * background with a soft flower pattern, the badge frames and the cards.
 *
 * Redeeming spends points from the learner's spendable balance
 * (totalPoints - pointsSpent). totalPoints itself, the lifetime learning
 * total used by progress and the gamification rules, never decreases.
 */
export type RewardType = 'avatar' | 'theme' | 'story' | 'certificate';
export interface RewardDefinition { type: RewardType; cost: number }

const items = (type: RewardType, cost: number, ids: string[]): Array<[string, RewardDefinition]> => ids.map((id) => [id, { type, cost }]);

export const REWARD_CATALOG: Readonly<Record<string, RewardDefinition>> = Object.freeze(Object.fromEntries([
  ...items('avatar', 50, ['avatar-bunga-raya', 'avatar-kopi', 'avatar-kucing', 'avatar-kelapa', 'avatar-burung', 'avatar-ikan', 'avatar-matahari', 'avatar-perisai']),
  ...items('theme', 100, ['theme-ocean', 'theme-forest', 'theme-sunset', 'theme-lavender']),
  ...items('theme', 200, ['theme-bunga-raya', 'theme-orkid', 'theme-teratai', 'theme-melur']),
  ...items('story', 100, ['story-phone', 'story-phishing', 'story-shopping', 'story-relationship', 'story-investment', 'story-family', 'story-passwords']),
  ...items('certificate', 600, ['certificate-scam-smart']),
]));

/** Reward types that can be switched on (equipped) after redeeming. */
export const EQUIPPABLE_TYPES: readonly RewardType[] = ['avatar', 'theme'];

export function spendableBalance(totalPoints: unknown, pointsSpent: unknown): number | null {
  const total = totalPoints ?? 0;
  const spent = pointsSpent ?? 0;
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(spent) || (total as number) < 0 || (spent as number) < 0) return null;
  return Math.max(0, (total as number) - (spent as number));
}
