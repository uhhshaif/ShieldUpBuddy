import net from 'node:net';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT_ID = 'demo-shieldupbuddy';
const HOST = '127.0.0.1';
const PORT = '8080';

if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== PROJECT_ID) {
  throw new Error(`Refusing to publish content to ${process.env.GCLOUD_PROJECT}.`);
}
if (process.env.FIRESTORE_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST !== `${HOST}:${PORT}`) {
  throw new Error(`Refusing to publish content outside ${HOST}:${PORT}.`);
}

function requireFirestoreEmulator() {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: HOST, port: Number(PORT) });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error('Timed out')); });
    socket.once('error', reject);
  });
}

try {
  await requireFirestoreEmulator();
} catch {
  throw new Error('Start the local emulator first with `npm run dev:local`.');
}

process.env.FIRESTORE_EMULATOR_HOST = `${HOST}:${PORT}`;
process.env.GCLOUD_PROJECT = PROJECT_ID;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT_ID });

const app = initializeApp({ projectId: PROJECT_ID }, 'shieldupbuddy-publish-local-guides');
const db = getFirestore(app);

try {
  const activities = await db.collection('activities').get();
  if (activities.size !== 7) {
    throw new Error(`Expected 7 seeded activities; found ${activities.size}. Run npm run seed:content:local first.`);
  }

  const batch = db.batch();
  for (const activity of activities.docs) {
    batch.update(activity.ref, { status: 'published' });
  }
  await batch.commit();
  const published = await db.collection('activities').get();
  if (published.size !== 7 || published.docs.some((activity) => activity.data().status !== 'published')) {
    throw new Error('The local activity status verification failed.');
  }
  console.log(`Published all ${activities.size} learning activities in the local emulator only.`);
  console.log('Cloud Firebase and user progress records were not changed.');
} finally {
  await app.delete();
}
