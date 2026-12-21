// Grants or revokes the administrator custom claim on a LOCAL emulator account.
// Usage (from the project root, with the emulators running):
//   npm run admin:grant:local -- admin@example.com
//   npm run admin:revoke:local -- admin@example.com
// The account must already exist (sign up in the app first). Any claim left over
// from the retired reviewer workflow is removed at the same time.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { setAdminClaim } from '../lib/adminAuth.js';

const projectId = 'demo-shieldupbuddy';
const configuredProject = process.env.GCLOUD_PROJECT ?? process.env.FIREBASE_PROJECT ?? projectId;
// Default to the local Auth emulator so this script can never reach a real project.
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (configuredProject !== projectId || !/^(127\.0\.0\.1|localhost|\[::1\]):9099$/.test(authHost)) {
  throw new Error('Admin role changes are limited to the local demo-shieldupbuddy Auth emulator on port 9099.');
}

const [mode, email] = process.argv.slice(2);
if (!['grant', 'revoke'].includes(mode) || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email)) {
  console.error('Usage: npm run admin:grant:local -- <email>   or   npm run admin:revoke:local -- <email>');
  process.exit(1);
}

const app = initializeApp({ projectId }, 'shieldupbuddy-admin-role');
try {
  await setAdminClaim(getAuth(app), email, mode === 'grant');
  console.log(mode === 'grant'
    ? 'Administrator role granted on the local emulator account.'
    : 'Administrator role removed from the local emulator account.');
} catch (error) {
  if (error?.code === 'auth/user-not-found') {
    console.error('No local emulator account uses that email. Sign up in the app first, then run this again.');
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  await app.delete();
}
