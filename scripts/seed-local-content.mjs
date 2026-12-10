import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectId = 'demo-shieldupbuddy';
const host = '127.0.0.1';
const port = 8080;

function requireEmulator() {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error('Timed out')); });
    socket.once('error', reject);
  });
}

try {
  await requireEmulator();
} catch {
  console.error('The local Firestore emulator is not running on 127.0.0.1:8080. Start it with `npm run dev:local` first.');
  process.exit(1);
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
child.on('error', (error) => {
  console.error(`Could not start local content seeding: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code) => { process.exitCode = code ?? 1; });
