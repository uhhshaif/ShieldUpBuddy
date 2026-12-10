import { mkdir } from 'node:fs/promises';

await mkdir(new URL('../.local/emulator-data/', import.meta.url), { recursive: true });
