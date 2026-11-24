import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'iife', target: 'es2020', outfile: 'dist/main.js' });
const ui = await build({ entryPoints: ['src/ui.ts'], bundle: true, format: 'iife', target: 'es2020', write: false });
const template = await readFile('src/ui.html', 'utf8');
await writeFile('dist/ui.html', template.replace('<!-- SCRIPT -->', `<script>${ui.outputFiles[0].text}</script>`));
// Node tests exercise the same bridge rules as the bundled plugin.
await build({ entryPoints: ['src/protocol.ts'], bundle: true, format: 'esm', platform: 'node', outfile: 'dist/protocol.mjs' });
