import { mkdir, rename, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const localRoot = resolve(projectRoot, '.local');
const exportPath = resolve(projectRoot, '.local/emulator-data');
const exportId = `${Date.now()}-${process.pid}`;
const stagingPath = resolve(localRoot, `emulator-data-next-${exportId}`);
const previousPath = resolve(localRoot, `emulator-data-previous-${exportId}`);
await mkdir(localRoot, { recursive: true });

const child = spawn('firebase', [
  'emulators:export',
  '--project', 'demo-shieldupbuddy',
  '--only', 'auth,firestore',
  stagingPath,
], {
  cwd: projectRoot,
  env: process.env,
  shell: process.platform === 'win32',
  stdio: ['inherit', 'pipe', 'pipe'],
});

let output = '';
for (const stream of [child.stdout, child.stderr]) {
  stream?.on('data', (chunk) => {
    const value = chunk.toString();
    output += value;
    (stream === child.stdout ? process.stdout : process.stderr).write(value);
  });
}

const exitCode = await new Promise((resolveExit, reject) => {
  child.once('error', reject);
  child.once('exit', (code) => resolveExit(code ?? 1));
});

const exportFiles = [
  resolve(stagingPath, 'firebase-export-metadata.json'),
  resolve(stagingPath, 'auth_export/accounts.json'),
  resolve(stagingPath, 'firestore_export/firestore_export.overall_export_metadata'),
];
const exportIsComplete = output.includes('Export complete') && await Promise.all(
  exportFiles.map(async (path) => {
    try { return (await stat(path)).size > 0; } catch { return false; }
  }),
).then((checks) => checks.every(Boolean));

if (!exportIsComplete || exitCode !== 0) {
  if (exportIsComplete) {
    console.log('Export files are complete. Firebase CLI reported a Windows Node shutdown assertion after export.');
  } else {
    throw new Error(`Firebase emulator export did not complete (exit code ${exitCode}). The previous saved snapshot was kept.`);
  }
}

let previousSnapshotMoved = false;
try {
  try {
    await stat(exportPath);
    await rename(exportPath, previousPath);
    previousSnapshotMoved = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await rename(stagingPath, exportPath);
} catch (error) {
  if (previousSnapshotMoved) await rename(previousPath, exportPath).catch(() => {});
  throw error;
}

if (previousSnapshotMoved) {
  console.log(`Prior emulator snapshot preserved at ${previousPath}.`);
}
console.log('Emulator data saved to .local/emulator-data.');
