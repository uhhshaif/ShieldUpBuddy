import { REQUIRED_TOPIC_IDS } from './rewardPolicy';
import { DIFFICULTIES, type Difficulty } from './questionGeneration';

export class InvalidGenerationRequest extends Error {}

export interface GenerationRequest {
  topicId: (typeof REQUIRED_TOPIC_IDS)[number];
  difficulty: Difficulty;
  /** Replace an existing set under the same activity ID (admin correction path). */
  regenerate: boolean;
  /** Add five new questions to an already published level's bank (same activity ID). */
  extend: boolean;
}

export function validateGenerationRequest(data: unknown, questionCount: number): GenerationRequest {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new InvalidGenerationRequest();
  const value = data as Record<string, unknown>;
  if (Object.keys(value).some((key) => !['topicId', 'difficulty', 'regenerate', 'extend'].includes(key))) throw new InvalidGenerationRequest();
  if (typeof value.topicId !== 'string' || !REQUIRED_TOPIC_IDS.includes(value.topicId as (typeof REQUIRED_TOPIC_IDS)[number])) throw new InvalidGenerationRequest();
  if (typeof value.difficulty !== 'string' || !DIFFICULTIES.includes(value.difficulty as Difficulty)) throw new InvalidGenerationRequest();
  if (value.regenerate !== undefined && typeof value.regenerate !== 'boolean') throw new InvalidGenerationRequest();
  if (value.extend !== undefined && typeof value.extend !== 'boolean') throw new InvalidGenerationRequest();
  if (value.regenerate === true && value.extend === true) throw new InvalidGenerationRequest();
  if (!Number.isSafeInteger(questionCount) || questionCount < 1 || questionCount > 10) throw new InvalidGenerationRequest();
  return {
    topicId: value.topicId as GenerationRequest['topicId'],
    difficulty: value.difficulty as Difficulty,
    regenerate: value.regenerate === true,
    extend: value.extend === true,
  };
}

export interface AuthoredRequest {
  topicId: GenerationRequest['topicId'];
  difficulty: Difficulty;
  /** The authored set: { topicId, difficulty, questions: [...] }, checked in full by the generation pipeline. */
  set: { topicId: string; difficulty: string; questions: unknown[] };
}

/** Most characters accepted for one authored set (ten questions fit comfortably). */
export const MAX_AUTHORED_SET_CHARACTERS = 40_000;

/** Validates the shape of an admin request to add authored questions to a level. */
export function validateAuthoredRequest(data: unknown): AuthoredRequest {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new InvalidGenerationRequest();
  const value = data as Record<string, unknown>;
  if (Object.keys(value).some((key) => !['topicId', 'difficulty', 'set'].includes(key))) throw new InvalidGenerationRequest();
  const base = validateGenerationRequest({ topicId: value.topicId, difficulty: value.difficulty }, 1);
  const set = value.set as Record<string, unknown> | undefined;
  if (!set || typeof set !== 'object' || Array.isArray(set) || !Array.isArray(set.questions)
    || set.topicId !== base.topicId || set.difficulty !== base.difficulty
    || JSON.stringify(set).length > MAX_AUTHORED_SET_CHARACTERS) throw new InvalidGenerationRequest();
  return { topicId: base.topicId, difficulty: base.difficulty, set: set as AuthoredRequest['set'] };
}
