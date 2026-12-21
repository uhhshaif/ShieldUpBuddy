import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const projectId = 'demo-shieldupbuddy';
const host = '127.0.0.1';
const port = 8080;

if (process.env.GCLOUD_PROJECT !== projectId || process.env.FIRESTORE_EMULATOR_HOST !== `${host}:${port}`) {
  throw new Error('Automatic starter-content setup is restricted to the demo Firestore emulator on 127.0.0.1:8080.');
}

const app = initializeApp({ projectId }, 'shieldupbuddy-ensure-local-content');
const db = getFirestore(app);
let topics;
try {
  topics = await db.collection('topics').limit(1).get();
} finally {
  await app.delete();
}

if (!topics.empty) {
  console.log('Existing local topic data found; starter content was left unchanged.');
  process.exit(0);
}

const seedScript = fileURLToPath(new URL('../functions/scripts/seedLearningContent.mjs', import.meta.url));
const child = spawn(process.execPath, [seedScript, '--apply', '--project-id', projectId], {
  stdio: 'inherit',
  env: {
    ...process.env,
    FIRESTORE_EMULATOR_HOST: `${host}:${port}`,
    GCLOUD_PROJECT: projectId,
    FIREBASE_CONFIG: JSON.stringify({ projectId }),
  },
});
const exitCode = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('exit', (code) => resolve(code ?? 1));
});
if (exitCode !== 0) throw new Error('Could not seed the empty local emulator with starter learning topics.');
