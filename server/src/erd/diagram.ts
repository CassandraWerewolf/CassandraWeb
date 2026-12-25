// The data model diagrams (docs/rebuild/erd/), made from the schema file:
// one overview with every table grouped by area (src/erd/overview.ts), and
// one diagram per area (src/erd/areas.ts) with each table's columns and
// foreign keys. ELK (elkjs, a dev-only package: EPL-2.0 OR
// GPL-3.0-or-later, never shipped with the site) lays them out with straight lines and right-angle turns
// (src/erd/layout.ts) and src/erd/render.ts draws the SVG, all in Node, so
// no browser or Homebrew tool is needed. `npm run erd` writes them
// (src/erd/cli.ts); a unit test fails when the committed files differ.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AREAS, type Area } from './areas.ts';
import { layoutArea } from './layout.ts';
import { layoutOverview } from './overview.ts';
import { renderDiagram, renderOverview } from './render.ts';
import { parseSchema, type Table } from './schema.ts';

/** The schema file the diagrams are drawn from. */
export const SCHEMA_FILE = resolve(import.meta.dirname, '../../../sql/werewolf_schema.sql');
/** Where the diagrams and their README go. */
export const ERD_DIR = resolve(import.meta.dirname, '../../../docs/rebuild/erd');

/**
 * Which area each table is in.
 * @param tables - The schema's tables.
 * @returns The area of each table, by name.
 * @throws Error naming every table that no area lists, or a table listed in two areas.
 */
export function areaOf(tables: readonly Table[]): Map<string, Area> {
  const map = new Map<string, Area>();
  for (const area of AREAS) {
    for (const t of area.tables) {
      const other = map.get(t);
      if (other) throw new Error(`${t} is in two areas: ${other.id} and ${area.id}.`);
      map.set(t, area);
    }
  }
  const missing = tables.filter((t) => !map.has(t.name)).map((t) => t.name);
  if (missing.length) {
    throw new Error(`These tables are in no area: ${missing.join(', ')}. Add each to an area in server/src/erd/areas.ts.`);
  }
  return map;
}

/** The README beside the diagrams: how to read and remake them, and each area's tables. */
function readme(tables: readonly Table[]): string {
  const present = new Set(tables.map((t) => t.name));
  const out = [
    '# The data model diagrams',
    '',
    'Made from `sql/werewolf_schema.sql` by `npm run erd` (`server/src/erd/`); do not edit them by hand.',
    'A unit test fails when the schema file changes and these files are not made again.',
    '',
    'The lines in every diagram are straight with right-angle turns. Lines that point at the same place merge into',
    'one line before they reach it, and a dot marks where one joins. Two lines never run on top of each other; where',
    'two different lines cross, the line going across hops over the other with a small half circle.',
    '',
    '- [overview.svg](overview.svg): every table by name, in a box per area. Inside an area, an arrow means a foreign',
    '  key from one table to the other. Links between areas are not drawn (nearly every area points at Games and',
    '  Users, which made a tangle): the line under each area names the areas it points at, and the area diagrams',
    '  draw those links. Click an area or a table to open its area.',
    '- One diagram per area (below), with each table\'s columns:',
    '  - **PK** marks the primary key\'s columns (names in bold), **FK** a foreign key\'s;',
    '  - **!** after a type: NOT NULL;',
    '  - a line goes from a foreign key\'s first column (right side) to the column it points at (left side, arrowhead);',
    '  - gray boxes are other areas\' tables that this area points at;',
    '  - hover over a table or a column for its COMMENT (and an enum\'s values), or over a line for its foreign keys.',
    '  Arrows from other areas into this one are drawn in those areas\' diagrams.',
    '',
    'Every table must be in exactly one area (`server/src/erd/areas.ts`): `npm run erd` fails',
    'and names the table when one is new.',
    '',
    'Tooling: [ELK](https://eclipse.dev/elk/) (the elkjs package) lays the diagrams out and our own code draws the SVG,',
    'all in Node. elkjs is a dev-only package (license EPL-2.0 OR GPL-3.0-or-later); it is never shipped with the site.',
    '',
    '## Areas',
    '',
  ];
  for (const area of AREAS) {
    const listed = area.tables.filter((n) => present.has(n));
    const waiting = area.tables.filter((n) => !present.has(n));
    out.push(`### [${area.title}](${area.id}.svg)`, '', area.about, '', listed.map((n) => `\`${n}\``).join(', ') || '(none yet)');
    if (waiting.length) out.push('', `Listed, not in the schema file yet: ${waiting.map((n) => `\`${n}\``).join(', ')}.`);
    out.push('');
  }
  return out.join('\n');
}

/** One file of docs/rebuild/erd/: its name and its contents. */
export interface ErdFile {
  name: string;
  content: string;
}

/**
 * Every file of docs/rebuild/erd/: overview.svg, one .svg per area, and README.md.
 * @param sql - The schema file's text; by default it is read from sql/werewolf_schema.sql.
 * @param only - When given, just these file names (for example `['games.svg']`).
 * @returns The files, in a fixed order.
 * @throws Error when a table is in no area (see {@link areaOf}).
 */
export async function buildErd(sql: string = readFileSync(SCHEMA_FILE, 'utf8'), only?: readonly string[]): Promise<ErdFile[]> {
  const tables = parseSchema(sql);
  areaOf(tables);
  const wanted = (name: string) => !only || only.includes(name);
  const files: ErdFile[] = [];
  if (wanted('overview.svg')) files.push({ name: 'overview.svg', content: renderOverview(await layoutOverview(tables)) });
  for (const area of AREAS) {
    const name = `${area.id}.svg`;
    if (wanted(name) && area.tables.some((n) => tables.some((t) => t.name === n))) {
      files.push({ name, content: renderDiagram(await layoutArea(area, tables)) });
    }
  }
  if (wanted('README.md')) files.push({ name: 'README.md', content: readme(tables) });
  return files;
}
