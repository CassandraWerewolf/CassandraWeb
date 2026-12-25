// npm run erd: writes the data model diagrams and their README to
// docs/rebuild/erd/ (src/erd/diagram.ts), and removes diagrams of areas
// that no longer exist. `npm run erd -- games.svg` writes just that file
// and removes nothing.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildErd, ERD_DIR } from './diagram.ts';

const only = process.argv.slice(2);
const files = await buildErd(undefined, only.length ? only : undefined);
if (only.length && files.length !== only.length) {
  throw new Error(`Not every one of these is a diagram file: ${only.join(', ')}.`);
}
mkdirSync(ERD_DIR, { recursive: true });
if (!only.length) {
  const keep = new Set(files.map((f) => f.name));
  for (const name of readdirSync(ERD_DIR)) {
    if (name.endsWith('.svg') && !keep.has(name)) rmSync(join(ERD_DIR, name));
  }
}
for (const f of files) writeFileSync(join(ERD_DIR, f.name), f.content);
console.log(`wrote ${ERD_DIR}: ${files.map((f) => f.name).join(', ')}`);
