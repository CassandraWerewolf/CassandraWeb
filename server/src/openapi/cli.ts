// npm run openapi: writes docs/api/openapi.json (src/openapi/document.ts) and
// prints what the source scan couldn't read.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildOpenApi } from './document.ts';

/** Where the document goes. */
const OUT = resolve(import.meta.dirname, '../../../docs/api/openapi.json');

const { document, warnings } = await buildOpenApi();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(document, null, 2)}\n`);
const paths = Object.values(document.paths as Record<string, object>);
const operations = paths.reduce((n, p) => n + Object.keys(p).length, 0);
console.log(`wrote ${OUT}: ${operations} operations, ${Object.keys((document.components as { schemas: object }).schemas).length} schemas`);
for (const w of warnings) console.log(`warning: ${w}`);
