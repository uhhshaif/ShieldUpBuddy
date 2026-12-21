/** Admin SDK is server-only and must never be imported by the client. */
import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { checkActivityAnswer, startActivityAttempt, submitActivityAttempt } from './callables';
export { addAuthoredQuestions, generateQuestionSet } from './questionGenerationCallable';
export { getQuestionGenerationStatus } from './questionGenerationStatus';
export { redeemReward, equipReward } from './rewardCallables';
