// The data model diagrams (docs/rebuild/erd/), made from the schema file:
// one overview with every table grouped by area (src/erd/areas.ts), and one
// diagram per area with each table's columns and foreign keys. Graphviz
// lays them out, compiled to WebAssembly (@hpcc-js/wasm-graphviz), so no
// browser or Homebrew tool is needed. `npm run erd` writes them
// (src/erd/cli.ts); a unit test fails when the committed files differ.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Graphviz } from '@hpcc-js/wasm-graphviz';
import { AREAS, type Area } from './areas.ts';
import { parseSchema, type Table } from './schema.ts';

/** The schema file the diagrams are drawn from. */
export const SCHEMA_FILE = resolve(import.meta.dirname, '../../../sql/werewolf_schema.sql');
/** Where the diagrams and their README go. */
export const ERD_DIR = resolve(import.meta.dirname, '../../../docs/rebuild/erd');

/** Tables so many others point at that the overview leaves their arrows out (the README says so). */
const HUBS = ['Users', 'Games'];
/** Graphviz has Helvetica's character widths built in, so boxes fit their text (browsers use Arial where it is missing). */
const FONT = 'Helvetica';
/** How many columns the overview spreads an area's unlinked tables over. */
const COLUMNS = 3;
/** The areas the overview draws in a second row, so it isn't one very wide row. */
const SECOND_ROW = ['jobs', 'players', 'stats'];
/** A table near the bottom of the first row, which the second row hangs under. */
const ANCHOR = 'Roles';

/** Text made safe inside a Graphviz HTML label or attribute. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A Graphviz quoted id. */
const id = (s: string) => `"${s.replace(/"/g, '\\"')}"`;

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

/** A table as a box listing its columns: key marks, name, type; comments as tooltips. */
function tableNode(t: Table, area: Area): string {
  const fkCols = new Set(t.foreignKeys.flatMap((f) => f.columns));
  const rows = t.columns.map((c) => {
    const marks = [t.primaryKey.includes(c.name) ? 'PK' : '', fkCols.has(c.name) ? 'FK' : ''].filter(Boolean).join(' ');
    const name = t.primaryKey.includes(c.name) ? `<B>${esc(c.name)}</B>` : esc(c.name);
    const tip = esc([c.fullType + (c.nullable ? ', may be NULL' : ''), c.comment].filter(Boolean).join(': '));
    return (
      `<TR><TD ALIGN="LEFT" PORT="${esc(c.name)}_in" TOOLTIP="${tip}">${marks ? `<FONT POINT-SIZE="9" COLOR="#555555">${marks}</FONT>` : ' '}</TD>` +
      `<TD ALIGN="LEFT" TOOLTIP="${tip}">${name}</TD>` +
      `<TD ALIGN="LEFT" PORT="${esc(c.name)}_out" TOOLTIP="${tip}"><FONT COLOR="#555555">${esc(c.type)}${c.nullable ? '' : ' <B>!</B>'}</FONT></TD></TR>`
    );
  });
  const tip = esc(t.comment ?? t.name);
  const head = `<TR><TD COLSPAN="3" BGCOLOR="${area.color}" TOOLTIP="${tip}"><B>${esc(t.name)}</B></TD></TR>`;
  return `  ${id(t.name)} [label=<<TABLE BORDER="0" CELLBORDER="1" CELLSPACING="0" CELLPADDING="3">${head}${rows.join('')}</TABLE>>];`;
}

/**
 * The DOT text of one area's diagram: its tables with their columns, every foreign key from them (dashed when it may be
 * NULL), and the other areas' tables they point at as small gray boxes.
 * @param area - The area to draw.
 * @param tables - The schema's tables.
 * @returns Graphviz DOT text.
 */
export function areaDot(area: Area, tables: readonly Table[]): string {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const own = area.tables.map((n) => byName.get(n)).filter((t): t is Table => t !== undefined);
  const owned = new Set(own.map((t) => t.name));
  const lines = [
    `digraph ${id(area.id)} {`,
    `  graph [rankdir=LR, fontname="${FONT}", fontsize=16, label=${id(`${area.title} (sql/werewolf_schema.sql)`)}, labelloc=t, nodesep=0.3, ranksep=0.9, tooltip=${id(area.title)}];`,
    `  node [shape=plain, fontname="${FONT}", fontsize=10];`,
    `  edge [fontname="${FONT}", fontsize=8, arrowsize=0.6, color="#555555"];`,
  ];
  for (const t of own) lines.push(tableNode(t, area));
  const outside = new Set<string>();
  for (const t of own) {
    for (const fk of t.foreignKeys) {
      const nullable = fk.columns.some((c) => t.columns.find((x) => x.name === c)?.nullable);
      const tip = esc(`${t.name} (${fk.columns.join(', ')}) → ${fk.table} (${fk.refColumns.join(', ')})`);
      const from = `${id(t.name)}:${id(`${fk.columns[0]!}_out`)}:e`;
      let to = `${id(fk.table)}:${id(`${fk.refColumns[0]!}_in`)}:w`;
      if (!owned.has(fk.table)) {
        outside.add(fk.table);
        to = id(fk.table);
      }
      lines.push(`  ${from} -> ${to} [tooltip="${tip}"${nullable ? ', style=dashed' : ''}];`);
    }
  }
  for (const name of [...outside].sort()) {
    lines.push(`  ${id(name)} [shape=box, style="rounded,filled", fillcolor="#f2f2f2", color="#999999", fontcolor="#555555", label=${id(name)}];`);
  }
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

/**
 * The DOT text of the overview: every table by name, in a box per area, with an arrow for each pair of tables that a
 * foreign key links, except the arrows to Users and Games, which nearly every table has.
 * @param tables - The schema's tables.
 * @returns Graphviz DOT text.
 */
export function overviewDot(tables: readonly Table[]): string {
  const areas = areaOf(tables);
  const present = new Set(tables.map((t) => t.name));
  const lines = [
    'digraph overview {',
    `  graph [fontname="${FONT}", fontsize=16, label="The data model: every table by area (arrows to Users and Games left out)", labelloc=t, compound=true, nodesep=0.25, ranksep=0.6];`,
    `  node [shape=box, style="rounded,filled", fontname="${FONT}", fontsize=10];`,
    '  edge [arrowsize=0.5, color="#777777"];',
  ];
  for (const area of AREAS) {
    const names = area.tables.filter((n) => present.has(n));
    if (!names.length) continue;
    lines.push(`  subgraph ${id(`cluster_${area.id}`)} {`);
    lines.push(`    graph [label=${id(area.title)}, style="rounded", color="#999999", fontsize=12, URL=${id(`${area.id}.svg`)}];`);
    for (const n of names) {
      const t = tables.find((x) => x.name === n)!;
      lines.push(`    ${id(n)} [fillcolor="${area.color}", tooltip="${esc(t.comment ?? n)}", URL=${id(`${area.id}.svg`)}];`);
    }
    lines.push('  }');
  }
  const pairs = new Set<string>();
  for (const t of tables) {
    for (const fk of t.foreignKeys) {
      if (HUBS.includes(fk.table) || fk.table === t.name || !areas.has(fk.table)) continue;
      const key = `${t.name}\u0000${fk.table}`;
      if (pairs.has(key)) continue;
      pairs.add(key);
      lines.push(`  ${id(t.name)} -> ${id(fk.table)};`);
    }
  }
  // Tables with no arrow would sit in one long row: spread each area's over
  // COLUMNS columns, joined by invisible edges.
  const linked = new Set([...pairs].flatMap((k) => k.split('\u0000')));
  for (const area of AREAS) {
    const loose = area.tables.filter((n) => present.has(n) && !linked.has(n));
    for (let i = COLUMNS; i < loose.length; i++) lines.push(`  ${id(loose[i - COLUMNS]!)} -> ${id(loose[i]!)} [style=invis];`);
  }
  // And the areas below the others: hung under ANCHOR by invisible edges.
  if (present.has(ANCHOR)) {
    for (const area of AREAS.filter((a) => SECOND_ROW.includes(a.id))) {
      const first = area.tables.find((n) => present.has(n));
      if (first) lines.push(`  ${id(ANCHOR)} -> ${id(first)} [style=invis];`);
    }
  }
  lines.push('}');
  return `${lines.join('\n')}\n`;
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
    '- [overview.svg](overview.svg): every table by name, grouped by area. An arrow means a foreign key',
    '  from one table to the other. The arrows to Users and Games are left out: nearly every table has them.',
    '  Click an area or a table to open its area.',
    '- One diagram per area (below), with each table\'s columns:',
    '  - **PK** marks the primary key\'s columns (names in bold), **FK** a foreign key\'s;',
    '  - **!** after a type: NOT NULL;',
    '  - an arrow goes from a foreign key\'s first column to the column it points at; dashed: it may be NULL;',
    '  - gray boxes are other areas\' tables that this area points at;',
    '  - hover over a table or a column for its COMMENT (and an enum\'s values).',
    '  Arrows from other areas into this one are drawn in those areas\' diagrams.',
    '',
    'Every table must be in exactly one area (`server/src/erd/areas.ts`): `npm run erd` fails',
    'and names the table when one is new.',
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
 * @returns The files, in a fixed order.
 * @throws Error when a table is in no area (see {@link areaOf}).
 */
export async function buildErd(sql: string = readFileSync(SCHEMA_FILE, 'utf8')): Promise<ErdFile[]> {
  const tables = parseSchema(sql);
  areaOf(tables);
  const graphviz = await Graphviz.load();
  const svg = (dot: string) => graphviz.dot(dot, 'svg');
  const files: ErdFile[] = [{ name: 'overview.svg', content: svg(overviewDot(tables)) }];
  for (const area of AREAS) {
    if (area.tables.some((n) => tables.some((t) => t.name === n))) {
      files.push({ name: `${area.id}.svg`, content: svg(areaDot(area, tables)) });
    }
  }
  files.push({ name: 'README.md', content: readme(tables) });
  return files;
}
