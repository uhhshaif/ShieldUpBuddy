/** Admin SDK is server-only and must never be imported by the client. */
import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { checkActivityAnswer, submitActivityAttempt } from './callables';
