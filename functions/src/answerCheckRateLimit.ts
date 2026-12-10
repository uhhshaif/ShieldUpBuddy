export const ANSWER_CHECK_LIMIT = 30;
export const ANSWER_CHECK_WINDOW_MS = 60_000;

export function consumeAnswerCheck(timestamps: number[], now: number): { allowed: boolean; timestamps: number[] } {
  if (!Number.isSafeInteger(now) || timestamps.some((time) => !Number.isSafeInteger(time))) {
    throw new TypeError('Answer-check timestamps must be safe integers.');
  }
  const recent = timestamps.filter((time) => time > now - ANSWER_CHECK_WINDOW_MS && time <= now);
  if (recent.length >= ANSWER_CHECK_LIMIT) return { allowed: false, timestamps: recent };
  return { allowed: true, timestamps: [...recent, now] };
}
