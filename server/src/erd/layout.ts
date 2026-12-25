// Lays out one area's data model diagram (src/erd/) with ELK's layered
// algorithm and orthogonal edge routing (elkjs): tables are boxes listing
// their columns; each foreign key is a line from its column's row (right
// side) to the referenced key's row (left side). Lines into the same key
// end at the same port, so ELK routes them as one trunk. Tables of other
// areas appear as small name-only boxes with one port.
//
// After the layout, this file works out where two lines of different
// trunks cross, so the drawing (src/erd/render.ts) can put a hop there, and
// checks that no two lines of different trunks run on top of each other.

import elkjs, { type ElkExtendedEdge, type ElkNode, type ElkPort } from 'elkjs/lib/elk.bundled.js';
import type { Area } from './areas.ts';
import type { Table } from './schema.ts';
import { textWidth } from './text.ts';

/** Sizes of the drawing, in SVG units (about pixels). */
export const SIZE = {
  font: 11,
  headFont: 12,
  rowHeight: 18,
  headHeight: 22,
  pad: 6,
  stubHeight: 24,
  hop: 4,
  title: 34,
} as const;

/** A point of the drawing. */
export interface Point {
  x: number;
  y: number;
}

/** A table box's three column widths: key marks, name, type. */
export interface ColumnWidths {
  marks: number;
  name: number;
  type: number;
}

/** One box of the drawing: a table of this area, or a name-only box for another area's table. */
export interface Box {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The table, for this area's tables; null for another area's. */
  table: Table | null;
  /** Column widths (this area's tables only). */
  widths: ColumnWidths | null;
}

/** One foreign key's line, as ELK routed it. */
export interface Line {
  id: string;
  /** The table and column it starts from. */
  from: { table: string; column: string };
  /** The table and key column it points at (for another area's table, its first key column). */
  to: { table: string; column: string };
  /** The port it ends at: lines with the same target port share a trunk. */
  targetPort: string;
  /** The port it starts from. */
  sourcePort: string;
  /** Its trunk: lines that share a source or target port, directly or through each other, have the same number. */
  trunk: number;
  /** The route: start, bends, end. */
  points: Point[];
}

/**
 * One straight run of a trunk: the union of its lines' pieces on one row or column, so a shared stretch is drawn
 * once. A horizontal run goes from (from, at) to (to, at); a vertical one from (at, from) to (at, to).
 */
export interface Run {
  trunk: number;
  horizontal: boolean;
  /** The y of a horizontal run, the x of a vertical one. */
  at: number;
  from: number;
  to: number;
}

/** A crossing of two trunks: the horizontal run `run` of `trunk` hops over a vertical run of another trunk at x. */
export interface Hop {
  trunk: number;
  /** The index of the horizontal run in the diagram's runs. */
  run: number;
  x: number;
}

/** One area's diagram, laid out. */
export interface Diagram {
  title: string;
  color: string;
  width: number;
  height: number;
  boxes: Box[];
  lines: Line[];
  /** Every trunk's straight runs, each stretch once. */
  runs: Run[];
  /** Where a horizontal run hops over another trunk's vertical run. */
  hops: Hop[];
  /** Where a line joins its trunk partway along (drawn as dots). */
  joins: Point[];
}

/** The width of a table box's columns, from its text. */
function columnWidths(t: Table): ColumnWidths {
  const pad = 2 * SIZE.pad;
  const fkCols = new Set(t.foreignKeys.flatMap((f) => f.columns));
  let marks = textWidth('PK FK', 9) + pad;
  let name = 0;
  let type = 0;
  for (const c of t.columns) {
    const m = [t.primaryKey.includes(c.name) ? 'PK' : '', fkCols.has(c.name) ? 'FK' : ''].filter(Boolean).join(' ');
    marks = Math.max(marks, textWidth(m, 9) + pad);
    name = Math.max(name, textWidth(c.name, SIZE.font, t.primaryKey.includes(c.name)) + pad);
    type = Math.max(type, textWidth(`${c.type}${c.nullable ? '' : ' !'}`, SIZE.font) + pad);
  }
  const head = textWidth(t.name, SIZE.headFont, true) + pad;
  if (marks + name + type < head) name += head - (marks + name + type);
  return { marks: Math.ceil(marks), name: Math.ceil(name), type: Math.ceil(type) };
}

/** The y of a column's row center inside its box. */
export function rowCenter(t: Table, column: string): number {
  const i = t.columns.findIndex((c) => c.name === column);
  return SIZE.headHeight + Math.max(i, 0) * SIZE.rowHeight + SIZE.rowHeight / 2;
}

const outPort = (table: string, column: string) => `${table}.${column}:out`;
const inPort = (table: string, column: string) => `${table}.${column}:in`;
const stubPort = (table: string) => `${table}:stub`;

/** ELK's settings: layered, left to right, orthogonal lines, wide gaps between parallel lines. */
const OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '36',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
  'elk.spacing.edgeEdge': '14',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  'elk.spacing.edgeNode': '20',
  'elk.layered.spacing.edgeNodeBetweenLayers': '24',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
  'elk.layered.unnecessaryBendpoints': 'true',
  'elk.padding': '[top=16,left=16,bottom=16,right=16]',
};

/**
 * Lays out one area's diagram.
 * @param area - The area to draw.
 * @param tables - The schema's tables.
 * @returns The boxes, the routed lines and their hops.
 * @throws Error when ELK leaves a line without a route.
 */
export async function layoutArea(area: Area, tables: readonly Table[]): Promise<Diagram> {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const own = area.tables.map((n) => byName.get(n)).filter((t): t is Table => t !== undefined);
  const owned = new Set(own.map((t) => t.name));
  const targetsUsed = new Set<string>();
  const outside = new Set<string>();
  for (const t of own) {
    for (const fk of t.foreignKeys) {
      if (owned.has(fk.table)) targetsUsed.add(inPort(fk.table, fk.refColumns[0]!));
      else outside.add(fk.table);
    }
  }

  const widths = new Map(own.map((t) => [t.name, columnWidths(t)]));
  const children: ElkNode[] = own.map((t) => {
    const w = widths.get(t.name)!;
    const width = w.marks + w.name + w.type;
    const height = SIZE.headHeight + t.columns.length * SIZE.rowHeight;
    const fkCols = new Set(t.foreignKeys.flatMap((f) => f.columns.slice(0, 1)));
    const ports: ElkPort[] = [];
    for (const c of t.columns) {
      const y = rowCenter(t, c.name);
      if (targetsUsed.has(inPort(t.name, c.name))) {
        ports.push({ id: inPort(t.name, c.name), x: 0, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } });
      }
      if (fkCols.has(c.name)) {
        ports.push({ id: outPort(t.name, c.name), x: width, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } });
      }
    }
    return { id: t.name, width, height, ports, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } };
  });
  for (const name of [...outside].sort()) {
    const width = Math.ceil(textWidth(name, SIZE.font) + 4 * SIZE.pad);
    children.push({
      id: name,
      width,
      height: SIZE.stubHeight,
      ports: [{ id: stubPort(name), x: 0, y: SIZE.stubHeight / 2, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } }],
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
    });
  }

  const meta = new Map<string, Omit<Line, 'points' | 'trunk'>>();
  const edges: ElkExtendedEdge[] = [];
  for (const t of own) {
    for (const fk of t.foreignKeys) {
      const id = `${t.name}:${fk.name}`;
      const sourcePort = outPort(t.name, fk.columns[0]!);
      const targetPort = owned.has(fk.table) ? inPort(fk.table, fk.refColumns[0]!) : stubPort(fk.table);
      meta.set(id, { id, from: { table: t.name, column: fk.columns[0]! }, to: { table: fk.table, column: fk.refColumns[0]! }, sourcePort, targetPort });
      edges.push({ id, sources: [sourcePort], targets: [targetPort] });
    }
  }

  // elkjs is CommonJS: under nodenext its constructor is the module's `default`.
  const elk = new elkjs.default();
  const graph: ElkNode = { id: 'root', layoutOptions: OPTIONS, children, edges };
  const laid = await elk.layout(graph);

  const top = SIZE.title;
  const boxes: Box[] = (laid.children ?? []).map((n) => ({
    name: n.id,
    x: round(n.x ?? 0),
    y: round((n.y ?? 0) + top),
    width: n.width ?? 0,
    height: n.height ?? 0,
    table: owned.has(n.id) ? byName.get(n.id)! : null,
    widths: widths.get(n.id) ?? null,
  }));

  const traced = traceLines(laid.edges ?? [], meta, top);

  return {
    title: `${area.title} (sql/werewolf_schema.sql)`,
    color: area.color,
    width: Math.ceil(laid.width ?? 0),
    height: Math.ceil((laid.height ?? 0) + top),
    boxes,
    ...traced,
  };
}

/** A line before routing: its ends and ports. */
export type LineEnds = Omit<Line, 'points' | 'trunk'>;

/** The lines of a laid-out drawing, with their trunks' runs, hops and joins. */
export type Traced = Pick<Diagram, 'lines' | 'runs' | 'hops' | 'joins'>;

/**
 * Turns ELK's routed edges into lines (rounded, without needless points), numbers their trunks and works out the runs,
 * hops and joins.
 * @param edges - ELK's routed edges.
 * @param ends - Each edge's ends and ports, by edge id.
 * @param dy - How far to move every point down (room for the title).
 * @returns The lines, runs, hops and joins.
 * @throws Error when ELK leaves a line without a route.
 */
export function traceLines(edges: readonly ElkExtendedEdge[], ends: ReadonlyMap<string, LineEnds>, dy: number): Traced {
  const trunks = trunkNumbers([...ends.values()]);
  const lines: Line[] = edges.map((e) => {
    const m = ends.get(e.id)!;
    const sections = e.sections ?? [];
    if (!sections.length) throw new Error(`ELK left the line ${e.id} without a route.`);
    const points: Point[] = [];
    for (const s of sections) {
      for (const p of [s.startPoint, ...(s.bendPoints ?? []), s.endPoint]) {
        const q = { x: round(p.x), y: round(p.y + dy) };
        const last = points.at(-1);
        if (!last || last.x !== q.x || last.y !== q.y) points.push(q);
      }
    }
    return { ...m, trunk: trunks.get(m.id)!, points: simplify(points) };
  });
  const runs = trunkRuns(lines);
  return { lines, runs, hops: findHops(runs), joins: findJoins(runs) };
}

/** A coordinate rounded to a tenth, so the output doesn't change with float noise. */
const round = (v: number) => Math.round(v * 10) / 10;

/** The route without points that lie on a straight run between their neighbors. */
function simplify(points: Point[]): Point[] {
  return points.filter((p, i) => {
    if (i === 0 || i === points.length - 1) return true;
    const a = points[i - 1]!;
    const b = points[i + 1]!;
    return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

/** Trunk numbers: lines sharing a source or target port, directly or through each other, share a number. */
function trunkNumbers(lines: readonly { id: string; sourcePort: string; targetPort: string }[]): Map<string, number> {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const add = (k: string) => {
    if (!parent.has(k)) parent.set(k, k);
  };
  for (const l of lines) {
    add(`s:${l.sourcePort}`);
    add(`t:${l.targetPort}`);
    parent.set(find(`s:${l.sourcePort}`), find(`t:${l.targetPort}`));
  }
  const numbers = new Map<string, number>();
  const result = new Map<string, number>();
  for (const l of lines) {
    const root = find(`t:${l.targetPort}`);
    if (!numbers.has(root)) numbers.set(root, numbers.size + 1);
    result.set(l.id, numbers.get(root)!);
  }
  return result;
}

/** One straight piece of a line. */
export interface Segment {
  line: string;
  trunk: number;
  a: Point;
  b: Point;
}

/**
 * Every straight piece of every line.
 * @param lines - The routed lines.
 * @returns The segments, horizontal and vertical (ELK's orthogonal routes have no others).
 */
export function segments(lines: readonly Line[]): Segment[] {
  return lines.flatMap((l) => l.points.slice(1).map((b, i) => ({ line: l.id, trunk: l.trunk, a: l.points[i]!, b })));
}

/**
 * Each trunk's runs: its lines' pieces on the same row or column joined where they touch or overlap.
 * @param lines - The routed lines.
 * @returns The runs, sorted by trunk, direction, position and start.
 */
export function trunkRuns(lines: readonly Line[]): Run[] {
  const groups = new Map<string, Run[]>();
  for (const s of segments(lines)) {
    const horizontal = s.a.y === s.b.y;
    const run: Run = horizontal
      ? { trunk: s.trunk, horizontal, at: s.a.y, from: Math.min(s.a.x, s.b.x), to: Math.max(s.a.x, s.b.x) }
      : { trunk: s.trunk, horizontal, at: s.a.x, from: Math.min(s.a.y, s.b.y), to: Math.max(s.a.y, s.b.y) };
    const key = `${run.trunk}|${horizontal ? 'h' : 'v'}|${run.at}`;
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  const out: Run[] = [];
  for (const list of groups.values()) {
    list.sort((p, q) => p.from - q.from);
    let cur = { ...list[0]! };
    for (const r of list.slice(1)) {
      if (r.from <= cur.to) cur.to = Math.max(cur.to, r.to);
      else {
        out.push(cur);
        cur = { ...r };
      }
    }
    out.push(cur);
  }
  return out.sort((p, q) => p.trunk - q.trunk || Number(q.horizontal) - Number(p.horizontal) || p.at - q.at || p.from - q.from);
}

/** v is strictly inside the open interval (lo, hi). */
const inside = (v: number, lo: number, hi: number) => v > lo && v < hi;

/**
 * Where trunks cross: each crossing hops on the horizontal run.
 * @param runs - The diagram's runs.
 * @returns One hop per crossing of a horizontal run with another trunk's vertical run.
 */
export function findHops(runs: readonly Run[]): Hop[] {
  const hops: Hop[] = [];
  runs.forEach((h, i) => {
    if (!h.horizontal) return;
    for (const v of runs) {
      if (v.horizontal || v.trunk === h.trunk) continue;
      if (inside(v.at, h.from, h.to) && inside(h.at, v.from, v.to)) hops.push({ trunk: h.trunk, run: i, x: v.at });
    }
  });
  return hops.sort((p, q) => p.run - q.run || p.x - q.x);
}

/**
 * Where lines of one trunk meet: a run ending partway along another run of the same trunk (a line joining or leaving
 * it), or two runs of the same trunk crossing (lines from both sides joining at one point).
 * @param runs - The diagram's runs.
 * @returns The join points, each once.
 */
export function findJoins(runs: readonly Run[]): Point[] {
  const found = new Map<string, Point>();
  for (const r of runs) {
    const ends = r.horizontal ? [{ x: r.from, y: r.at }, { x: r.to, y: r.at }] : [{ x: r.at, y: r.from }, { x: r.at, y: r.to }];
    for (const p of ends) {
      for (const o of runs) {
        if (o === r || o.trunk !== r.trunk || o.horizontal === r.horizontal) continue;
        const along = o.horizontal ? p.x : p.y;
        const across = o.horizontal ? p.y : p.x;
        if (across === o.at && inside(along, o.from, o.to)) found.set(`${p.x},${p.y}`, p);
      }
    }
    if (!r.horizontal) continue;
    for (const v of runs) {
      if (v.horizontal || v.trunk !== r.trunk) continue;
      if (inside(v.at, r.from, r.to) && inside(r.at, v.from, v.to)) found.set(`${v.at},${r.at}`, { x: v.at, y: r.at });
    }
  }
  return [...found.values()].sort((p, q) => p.x - q.x || p.y - q.y);
}

/**
 * Stretches where runs of different trunks lie on top of each other (the layout's spacing should leave none).
 * @param runs - The diagram's runs.
 * @returns Each overlapping pair of trunk numbers, with where.
 */
export function findOverlaps(runs: readonly Run[]): { trunks: [number, number]; at: number; from: number; to: number }[] {
  const out: { trunks: [number, number]; at: number; from: number; to: number }[] = [];
  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const p = runs[i]!;
      const q = runs[j]!;
      if (p.trunk === q.trunk || p.horizontal !== q.horizontal || p.at !== q.at) continue;
      const from = Math.max(p.from, q.from);
      const to = Math.min(p.to, q.to);
      if (to - from > 0.5) out.push({ trunks: [p.trunk, q.trunk], at: p.at, from, to });
    }
  }
  return out;
}

/**
 * Places where a run of one trunk ends on a run of another trunk, which would look like a join (the layout should
 * leave none).
 * @param runs - The diagram's runs.
 * @returns Each touching pair of trunk numbers, with the point.
 */
export function findTouches(runs: readonly Run[]): { trunks: [number, number]; x: number; y: number }[] {
  const out: { trunks: [number, number]; x: number; y: number }[] = [];
  for (const r of runs) {
    const ends = r.horizontal ? [{ x: r.from, y: r.at }, { x: r.to, y: r.at }] : [{ x: r.at, y: r.from }, { x: r.at, y: r.to }];
    for (const p of ends) {
      for (const o of runs) {
        if (o.trunk === r.trunk) continue;
        const along = o.horizontal ? p.x : p.y;
        const across = o.horizontal ? p.y : p.x;
        if (across === o.at && along >= o.from && along <= o.to) out.push({ trunks: [r.trunk, o.trunk], x: p.x, y: p.y });
      }
    }
  }
  return out;
}

/**
 * Places where runs of different trunks run side by side closer than `min`, which reads as one line (the layout
 * should leave none).
 * @param runs - The diagram's runs.
 * @param min - The smallest gap allowed between parallel runs, in SVG units.
 * @returns Each crowded pair of trunk numbers, with the two positions and how long they run side by side.
 */
export function findCrowding(runs: readonly Run[], min: number): { trunks: [number, number]; at: [number, number]; length: number }[] {
  const out: { trunks: [number, number]; at: [number, number]; length: number }[] = [];
  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const p = runs[i]!;
      const q = runs[j]!;
      if (p.trunk === q.trunk || p.horizontal !== q.horizontal) continue;
      const gap = Math.abs(p.at - q.at);
      const length = Math.min(p.to, q.to) - Math.max(p.from, q.from);
      if (gap > 0 && gap < min && length > 0.5) out.push({ trunks: [p.trunk, q.trunk], at: [p.at, q.at], length });
    }
  }
  return out;
}
