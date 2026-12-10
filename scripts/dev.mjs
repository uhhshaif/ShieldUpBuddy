import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';
const shell = isWindows;
const localFrontendEnv = {
  ...process.env,
  VITE_FIREBASE_API_KEY: 'fake-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-shieldupbuddy.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'demo-shieldupbuddy',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-shieldupbuddy.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
  VITE_FIREBASE_APP_ID: '1:123456789:web:local',
  VITE_FIREBASE_USE_EMULATORS: 'true',
};
const children = [
  spawn('npm', ['run', 'dev:emulators'], { stdio: 'inherit', shell }),
  spawn('npm', ['run', 'dev:frontend'], { stdio: 'inherit', shell, env: localFrontendEnv }),
];
let stopping = false;

function stopChildren(signal = 'SIGINT') {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  }
}

process.on('SIGINT', () => stopChildren('SIGINT'));
process.on('SIGTERM', () => stopChildren('SIGTERM'));

for (const child of children) {
  child.on('error', (error) => {
    console.error(`Could not start a development process: ${error.message}`);
    stopChildren();
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    if (!stopping) {
      process.exitCode = code ?? 1;
      stopChildren();
    }
  });
}
