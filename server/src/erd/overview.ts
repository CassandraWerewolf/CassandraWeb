// Lays out the overview of the data model diagrams (src/erd/): every table
// by name, in a box per area (src/erd/areas.ts). Inside an area, a line goes
// from a table to each table of the same area that one of its foreign keys
// points at, routed like the area diagrams (src/erd/layout.ts): right-angle
// turns, lines into one table merged, hops where lines cross. Links between
// areas are not drawn (nearly every area points at Games and Users, which
// made a tangle); each area box names the areas it points at instead, and
// the area diagrams draw those links in full.

import elkjs, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import { AREAS, type Area } from './areas.ts';
import { type LineEnds, SIZE, type Traced, traceLines } from './layout.ts';
import type { Table } from './schema.ts';
import { textWidth } from './text.ts';

/** Sizes of the overview's boxes, in SVG units. */
export const OVERVIEW = {
  tableHeight: 24,
  areaTitle: 30,
  pointsAt: 22,
  font: 10,
} as const;

/** One table's box in the overview. */
export interface OverviewTable {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Its COMMENT, or null. */
  comment: string | null;
}

/** One area's box in the overview, holding its tables. */
export interface OverviewArea {
  area: Area;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The titles of the other areas that this area's foreign keys point at, in AREAS order. */
  pointsAt: string[];
  tables: OverviewTable[];
}

/** The overview, laid out. */
export interface Overview extends Traced {
  title: string;
  width: number;
  height: number;
  areas: OverviewArea[];
}

/** The text under an area's tables that names the areas it points at. */
export const pointsAtText = (titles: readonly string[]) => `Points at: ${titles.join(', ')}`;

/** ELK's settings for the page: the area boxes packed in rows, in AREAS order. */
const PAGE: Record<string, string> = {
  'elk.algorithm': 'rectpacking',
  'elk.aspectRatio': '1.6',
  'elk.spacing.nodeNode': '24',
  'elk.padding': '[top=16,left=16,bottom=16,right=16]',
  'elk.json.edgeCoords': 'ROOT',
  'elk.json.shapeCoords': 'ROOT',
};

/** ELK's settings inside an area: like the area diagrams, with loose tables packed into a wide block. */
const AREA: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.aspectRatio': '2',
  'elk.spacing.nodeNode': '12',
  'elk.layered.spacing.nodeNodeBetweenLayers': '44',
  'elk.spacing.edgeEdge': '14',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  'elk.spacing.edgeNode': '16',
  'elk.spacing.componentComponent': '14',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'LEFTUP',
  'elk.layered.unnecessaryBendpoints': 'true',
  'elk.nodeSize.constraints': 'MINIMUM_SIZE',
};

/**
 * Lays out the overview.
 * @param tables - The schema's tables; every one must be in an area (see areaOf in src/erd/diagram.ts).
 * @returns The area boxes with their tables, and the lines inside the areas.
 * @throws Error when ELK leaves a line without a route.
 */
export async function layoutOverview(tables: readonly Table[]): Promise<Overview> {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const areaIdOf = new Map(AREAS.flatMap((a) => a.tables.map((n) => [n, a.id] as const)));
  const areas = AREAS.filter((a) => a.tables.some((n) => byName.has(n)));

  const ends = new Map<string, LineEnds>();
  const inner = new Map<string, ElkExtendedEdge[]>();
  const pointsAt = new Map<string, Set<string>>();
  for (const t of tables) {
    const from = areaIdOf.get(t.name)!;
    for (const fk of t.foreignKeys) {
      const to = areaIdOf.get(fk.table);
      if (!to || fk.table === t.name) continue;
      if (to !== from) {
        pointsAt.set(from, (pointsAt.get(from) ?? new Set()).add(to));
        continue;
      }
      const id = `${t.name}>${fk.table}`;
      if (ends.has(id)) continue;
      // Each line its own start port, so only lines into the same table merge.
      const sourcePort = `${id}:out`;
      const targetPort = `${fk.table}:in`;
      ends.set(id, { id, from: { table: t.name, column: '' }, to: { table: fk.table, column: '' }, sourcePort, targetPort });
      inner.set(from, [...(inner.get(from) ?? []), { id, sources: [sourcePort], targets: [targetPort] }]);
    }
  }
  const outPorts = new Map<string, string[]>();
  for (const e of ends.values()) outPorts.set(e.from.table, [...(outPorts.get(e.from.table) ?? []), e.sourcePort]);

  const titles = (a: Area) => areas.filter((o) => pointsAt.get(a.id)?.has(o.id)).map((o) => o.title);
  const children: ElkNode[] = areas.map((a) => {
    const names = a.tables.filter((n) => byName.has(n));
    const pts = titles(a);
    const minWidth = Math.ceil(
      Math.max(textWidth(a.title, SIZE.headFont, true), pts.length ? textWidth(pointsAtText(pts), OVERVIEW.font) : 0) + 2 * SIZE.pad + 12,
    );
    const bottom = pts.length ? OVERVIEW.pointsAt : 12;
    return {
      id: `area:${a.id}`,
      layoutOptions: {
        ...AREA,
        'elk.padding': `[top=${OVERVIEW.areaTitle},left=12,bottom=${bottom},right=12]`,
        'elk.nodeSize.minimum': `(${minWidth}, 0)`,
      },
      children: names.map((n) => {
        const width = Math.ceil(textWidth(n, SIZE.font) + 4 * SIZE.pad);
        const h = OVERVIEW.tableHeight / 2;
        return {
          id: n,
          width,
          height: OVERVIEW.tableHeight,
          layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE' },
          ports: [
            { id: `${n}:in`, x: 0, y: h, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } },
            ...(outPorts.get(n) ?? []).map((id) => ({ id, x: width, y: h, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } })),
          ],
        };
      }),
      edges: inner.get(a.id) ?? [],
    };
  });

  const graph: ElkNode = { id: 'root', layoutOptions: PAGE, children };
  // elkjs is CommonJS: under nodenext its constructor is the module's `default`.
  const laid = await new elkjs.default().layout(graph);
  const top = SIZE.title;
  const r = (v: number | undefined) => Math.round((v ?? 0) * 10) / 10;
  const boxes: OverviewArea[] = (laid.children ?? []).map((n) => ({
    area: areas.find((a) => `area:${a.id}` === n.id)!,
    x: r(n.x),
    y: r((n.y ?? 0) + top),
    width: r(n.width),
    height: r(n.height),
    pointsAt: titles(areas.find((a) => `area:${a.id}` === n.id)!),
    tables: (n.children ?? []).map((c) => ({
      name: c.id,
      x: r(c.x),
      y: r((c.y ?? 0) + top),
      width: r(c.width),
      height: r(c.height),
      comment: byName.get(c.id)?.comment ?? null,
    })),
  }));
  const edges = (laid.children ?? []).flatMap((n) => n.edges ?? []);

  return {
    title: 'The data model: every table by area (sql/werewolf_schema.sql)',
    width: Math.ceil(laid.width ?? 0),
    height: Math.ceil((laid.height ?? 0) + top),
    areas: boxes,
    ...traceLines(edges, ends, top),
  };
}
