import { mkdir, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const exportPath = resolve(projectRoot, '.local/emulator-data');
await mkdir(resolve(projectRoot, '.local'), { recursive: true });

const child = spawn('firebase', [
  'emulators:export',
  '--project', 'demo-shieldupbuddy',
  '--only', 'auth,firestore',
  '--force', exportPath,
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

child.on('error', (error) => {
  console.error(`Could not export emulator data: ${error.message}`);
  process.exitCode = 1;
});

child.on('exit', async (code) => {
  if (code === 0) return;

  const exportFiles = [
    resolve(exportPath, 'firebase-export-metadata.json'),
    resolve(exportPath, 'auth_export/accounts.json'),
    resolve(exportPath, 'firestore_export/firestore_export.overall_export_metadata'),
  ];
  const exportIsComplete = output.includes('Export complete') && await Promise.all(
    exportFiles.map(async (path) => {
      try { return (await stat(path)).size > 0; } catch { return false; }
    }),
  ).then((checks) => checks.every(Boolean));

  if (exportIsComplete) {
    console.log('Export files are complete. Firebase CLI reported a Windows Node shutdown assertion after the export finished.');
    return;
  }
  process.exitCode = code ?? 1;
});
