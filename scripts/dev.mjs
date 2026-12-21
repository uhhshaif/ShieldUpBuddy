import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const isWindows = process.platform === 'win32';
const shell = isWindows;
const children = [];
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
let stopping = false;

function stopChildren(signal = 'SIGINT') {
  if (stopping) return;
  stopping = true;
  void (async () => {
    if (await portIsReady(8080)) {
      try {
        const exportScript = fileURLToPath(new URL('./export-emulator-data.mjs', import.meta.url));
        const exportCode = await runSetupScript(exportScript);
        if (exportCode !== 0) {
          console.error('Emulator export failed. The previous saved snapshot was kept.');
          process.exitCode = 1;
        }
      } catch (error) {
        console.error(`Could not export emulator data before shutdown: ${error.message}`);
        process.exitCode = 1;
      }
    }

    const runningChildren = [...children];
    if (isWindows) {
      await Promise.all(runningChildren.map(async (child) => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        await new Promise((resolve) => {
          killer.once('error', () => { child.kill(signal); resolve(); });
          killer.once('exit', resolve);
        });
      }));
    } else {
      for (const child of runningChildren) {
        if (child.exitCode === null && child.signalCode === null) child.kill(signal);
      }
    }
    await Promise.all(runningChildren.map(waitForChild));
  })();
}

function monitor(child, name) {
  child.on('error', (error) => {
    console.error(`Could not start ${name}: ${error.message}`);
    process.exitCode = 1;
    stopChildren();
  });
  child.on('exit', (code) => {
    if (!stopping) {
      process.exitCode = code ?? 1;
      stopChildren();
    }
  });
  return child;
}

function portIsReady(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

async function waitForFirestore() {
  for (let attempt = 0; attempt < 120 && !stopping; attempt += 1) {
    if (await portIsReady(8080)) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function runSetupScript(scriptPath, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], { stdio: 'inherit', env });
    children.push(child);
    child.once('error', reject);
    child.once('exit', (code) => {
      children.splice(children.indexOf(child), 1);
      resolve(code ?? 1);
    });
  });
}

function waitForChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => child.once('exit', resolve));
}

process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => stopChildren('SIGTERM'));

async function startLocalApp() {
  try {
    const buildCode = await runCommand('npm', ['--prefix', 'functions', 'run', 'build']);
    if (buildCode !== 0) throw new Error('Cloud Functions build failed. The local app was not started.');
    const prepareCode = await runSetupScript(fileURLToPath(new URL('./prepare-emulator-data.mjs', import.meta.url)));
    if (prepareCode !== 0) throw new Error('Could not prepare the local emulator data directory.');

    const firebaseCli = findFirebaseCli();
    const projectRoot = fileURLToPath(new URL('../', import.meta.url));
    const emulator = monitor(spawn(process.execPath, [firebaseCli, 'emulators:start', '--project', 'demo-shieldupbuddy',
      '--import', '.local/emulator-data', '--export-on-exit', '.local/emulator-data'], {
      cwd: projectRoot, stdio: 'inherit',
    }), 'Firebase emulators');
    children.push(emulator);

    const ready = await waitForFirestore();
    if (!ready && !stopping) throw new Error('Firestore Emulator did not start on port 8080.');
    if (stopping) {
      await waitForChild(emulator);
      return;
    }

    const setupEnv = {
      ...process.env,
      GCLOUD_PROJECT: 'demo-shieldupbuddy',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      FIREBASE_CONFIG: JSON.stringify({ projectId: 'demo-shieldupbuddy' }),
    };
    const setupCode = await runSetupScript(fileURLToPath(new URL('./ensure-local-content.mjs', import.meta.url)), setupEnv);
    if (setupCode !== 0) throw new Error('Local starter-content setup failed. The frontend was not started.');
    if (stopping) {
      await waitForChild(emulator);
      return;
    }

    const frontendPath = fileURLToPath(new URL('../frontend/node_modules/vite/bin/vite.js', import.meta.url));
    const frontend = monitor(spawn(process.execPath, [frontendPath], {
      cwd: fileURLToPath(new URL('../frontend/', import.meta.url)),
      stdio: 'inherit',
      env: localFrontendEnv,
    }), 'Vite frontend');
    children.push(frontend);
  } catch (error) {
    if (!stopping) {
      console.error(error.message);
      process.exitCode = 1;
      stopChildren();
    }
  }
}

function findFirebaseCli() {
  const prefixes = [process.env.npm_config_prefix, process.env.APPDATA ? resolve(process.env.APPDATA, 'npm') : null,
    process.env.HOME ? resolve(process.env.HOME, '.npm-global') : null, '/usr/local'];
  const candidates = prefixes.filter(Boolean).map((prefix) => resolve(prefix, 'node_modules/firebase-tools/lib/bin/firebase.js'));
  const cli = candidates.find((candidate) => existsSync(candidate));
  if (!cli) throw new Error('Could not find Firebase CLI in the global npm installation.');
  return cli;
}

function runCommand(command, args, env = process.env) {
  return new Promise((resolveCode, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', env, shell });
    children.push(child);
    child.once('error', reject);
    child.once('exit', (code) => {
      children.splice(children.indexOf(child), 1);
      resolveCode(code ?? 1);
    });
  });
}

await startLocalApp();
