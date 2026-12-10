import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { migrateLegacyAttempt } from '../lib/legacyAttemptMigration.js';

const projectId = process.env.GCLOUD_PROJECT;
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const apply = process.argv.includes('--apply');
const unknownArgs = process.argv.slice(2).filter((arg) => arg !== '--apply');
if (unknownArgs.length) throw new Error(`Unknown argument(s): ${unknownArgs.join(', ')}`);
if (projectId !== 'demo-shieldupbuddy'
  || !/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(emulatorHost)) {
  throw new Error('Refusing to run: set GCLOUD_PROJECT=demo-shieldupbuddy and FIRESTORE_EMULATOR_HOST to a local emulator address.');
}

const app = initializeApp({ projectId }, `legacy-attempt-migration-${Date.now()}`);
const db = getFirestore(app);
let scanned = 0;
let planned = 0;
let changed = 0;
let failed = 0;

try {
  const snapshot = await db.collection('attempts').get();
  console.log(`${apply ? 'APPLY' : 'DRY RUN'}: scanned ${snapshot.size} attempt documents in ${projectId} at ${emulatorHost}.`);
  for (const document of snapshot.docs) {
    scanned += 1;
    if (!Object.hasOwn(document.data(), 'answerResults')) continue;
    try {
      const result = await migrateLegacyAttempt(db, document.id, apply);
      if (apply && result === 'migrated') changed += 1;
      if (!apply && result === 'migrated') planned += 1;
      console.log(`${apply ? 'Migrated' : 'Would migrate'} ${document.id}.`);
    } catch (error) {
      failed += 1;
      console.error(`Could not migrate ${document.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  console.log(`Summary: scanned=${scanned}, ${apply ? 'migrated' : 'wouldMigrate'}=${apply ? changed : planned}, failed=${failed}.`);
  if (failed) process.exitCode = 1;
} finally {
  await app.delete();
}
