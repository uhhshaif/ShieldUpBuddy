import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { geminiProvider, QUESTIONS_PER_SET } from './questionGeneration';
import { validateAuthoredRequest, validateGenerationRequest, InvalidGenerationRequest } from './generationRequest';
import { requireAdmin } from './adminAuth';
import { runGenerationForSet } from './questionSetGeneration';

const db = getFirestore();
// The Gemini key exists only in backend secret configuration (functions/.secret.local
// for the emulator). It is never sent to, or readable by, the React app.
const geminiApiKey = defineSecret('GEMINI_API_KEY');

/** Admin only: generate, validate and (only if valid) publish one topic/difficulty set. */
export const generateQuestionSet = onCall({ secrets: [geminiApiKey], timeoutSeconds: 300 }, async (request) => {
  // Authorization comes first, so a denied caller never consumes generation quota.
  const uid = requireAdmin(request.auth);
  let input;
  try {
    input = validateGenerationRequest(request.data, QUESTIONS_PER_SET);
  } catch (error) {
    if (error instanceof InvalidGenerationRequest) throw new HttpsError('invalid-argument', 'Choose a valid topic and difficulty.');
    throw error;
  }
  const apiKey = geminiApiKey.value();
  if (!apiKey) throw new HttpsError('failed-precondition', 'Gemini is not configured for the backend.');
  return runGenerationForSet(db, { uid, request: input, provider: geminiProvider(apiKey), source: 'gemini-generated' });
});

/**
 * Admin only: add questions written outside the app (labelled claude-authored) to a published
 * level. They pass the same structure, content, similarity and Gemini answer checks as generated
 * questions and count against the same hourly limit; only Gemini's writing step is skipped.
 */
export const addAuthoredQuestions = onCall({ secrets: [geminiApiKey], timeoutSeconds: 300 }, async (request) => {
  const uid = requireAdmin(request.auth);
  let input;
  try {
    input = validateAuthoredRequest(request.data);
  } catch (error) {
    if (error instanceof InvalidGenerationRequest) throw new HttpsError('invalid-argument', 'Send a topic, a difficulty and a matching set of questions.');
    throw error;
  }
  const apiKey = geminiApiKey.value();
  if (!apiKey) throw new HttpsError('failed-precondition', 'Gemini is not configured for the backend.');
  return runGenerationForSet(db, {
    uid, request: { topicId: input.topicId, difficulty: input.difficulty, regenerate: false, extend: true },
    provider: geminiProvider(apiKey), source: 'claude-authored', authored: input.set,
  });
});
