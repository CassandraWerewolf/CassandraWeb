// The data model diagrams (src/erd/, docs/dev/erd/).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../../src/erd/areas.ts';
import { areaOf, buildErd, ERD_DIR, SCHEMA_FILE } from '../../src/erd/diagram.ts';
import { type Diagram, findCrowding, findOverlaps, findTouches, layoutArea, rowCenter, type Run, segments, type Traced } from '../../src/erd/layout.ts';
import { layoutOverview, pointsAtText } from '../../src/erd/overview.ts';
import { renderDiagram, renderOverview } from '../../src/erd/render.ts';
import { parseSchema } from '../../src/erd/schema.ts';

const schema = readFileSync(SCHEMA_FILE, 'utf8');

/** Different trunks never share a stretch, never end on each other, and never run closer than 8 units side by side. */
function expectApart(d: Traced) {
  expect(findOverlaps(d.runs)).toEqual([]);
  expect(findTouches(d.runs)).toEqual([]);
  expect(findCrowding(d.runs, 8)).toEqual([]);
}

/** Every crossing of two trunks, found from the raw line pieces, has a hop; every crossing within a trunk has a dot. */
function expectHops(d: Traced) {
  const segs = segments(d.lines);
  const inside = (v: number, a: number, b: number) => v > Math.min(a, b) && v < Math.max(a, b);
  const crossings = new Set<string>();
  for (const h of segs.filter((s) => s.a.y === s.b.y && s.a.x !== s.b.x)) {
    for (const v of segs.filter((s) => s.a.x === s.b.x && s.a.y !== s.b.y && s.trunk !== h.trunk)) {
      if (inside(v.a.x, h.a.x, h.b.x) && inside(h.a.y, v.a.y, v.b.y)) crossings.add(`${h.trunk}|${v.a.x}|${h.a.y}`);
    }
  }
  const hops = new Set(d.hops.map((p) => `${p.trunk}|${p.x}|${d.runs[p.run]!.at}`));
  expect([...hops].sort()).toEqual([...crossings].sort());
  const dots = new Set(d.joins.map((j) => `${j.x}|${j.y}`));
  const runs: readonly Run[] = d.runs;
  for (const h of runs.filter((r) => r.horizontal)) {
    for (const v of runs.filter((r) => !r.horizontal && r.trunk === h.trunk)) {
      if (inside(v.at, h.from, h.to) && inside(h.at, v.from, v.to)) expect(dots.has(`${v.at}|${h.at}`), `dot at ${v.at},${h.at}`).toBe(true);
    }
  }
}

describe('docs/dev/erd', () => {
  it('matches the schema file (run npm run erd after changing sql/werewolf_schema.sql)', async () => {
    const files = await buildErd(schema);
    const committed = readdirSync(ERD_DIR).sort();
    expect(committed).toEqual(files.map((f) => f.name).sort());
    for (const f of files) expect(readFileSync(join(ERD_DIR, f.name), 'utf8'), f.name).toBe(f.content);
  });
});

describe('views and triggers are described in docs/dev/database.md', () => {
  it('every view and every trigger has a row', () => {
    const doc = readFileSync(join(import.meta.dirname, '../../../docs/dev/database.md'), 'utf8');
    const routines = readFileSync(join(import.meta.dirname, '../../../sql/werewolf_routines.sql'), 'utf8');
    const names = [...schema.matchAll(/VIEW `([^`]+)` AS/g), ...routines.matchAll(/TRIGGER `([^`]+)`/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n) => !doc.includes(`| \`${n}\` |`))).toEqual([]);
  });
});

describe('parseSchema', () => {
  const tables = parseSchema(schema);

  it('every table and every column has a description (docs/dev/documentation.md)', () => {
    const missing = tables.flatMap((t) => [
      ...(t.comment ? [] : [t.name]),
      ...t.columns.filter((c) => !c.comment).map((c) => `${t.name}.${c.name}`),
    ]);
    expect(missing).toEqual([]);
  });

  it('reads every table, column, primary key and foreign key of the schema file', () => {
    expect(tables.length).toBe((schema.match(/^CREATE TABLE /gm) ?? []).length);
    expect(tables.reduce((n, t) => n + t.foreignKeys.length, 0)).toBe((schema.match(/^ {2}CONSTRAINT `[^`]+` FOREIGN KEY/gm) ?? []).length);
    expect(tables.every((t) => t.columns.length > 0 && t.primaryKey.length > 0)).toBe(true);
    const orders = tables.find((t) => t.name === 'Item_orders')!;
    expect(orders.comment).toContain('Physics item orders');
    expect(orders.columns.find((c) => c.name === 'kind')).toMatchObject({ type: 'enum(…)', fullType: "enum('pickup','pass','drop')", nullable: false });
    expect(orders.foreignKeys.find((f) => f.name === 'fk_Item_orders_seat')).toEqual({
      name: 'fk_Item_orders_seat',
      columns: ['seat_id', 'game_id'],
      table: 'Seats',
      refColumns: ['id', 'game_id'],
    });
  });

  it('reads NOT NULL and the comment from a column definition that goes on over lines', () => {
    const [t] = parseSchema(
      "CREATE TABLE `A` (\n  `id` int(5) unsigned NOT NULL COMMENT 'Row id',\n  `kind` enum('a',\n              'b') NOT NULL\n    COMMENT 'Which one',\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB COMMENT='A';\n",
    );
    expect(t!.columns[1]).toMatchObject({ name: 'kind', nullable: false, comment: 'Which one' });
    expect(t!.primaryKey).toEqual(['id']);
  });

  it('reads a quoted comment with an apostrophe, and leaves the views out', () => {
    const t = parseSchema(
      "CREATE TABLE `A` (\n  `id` int(5) unsigned NOT NULL COMMENT 'It''s the id',\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB COMMENT='A (test); it''s small';\n" +
        '/*!50001 CREATE TABLE `V` (\n  `x` tinyint NOT NULL\n) ENGINE=MyISAM */;\n',
    );
    expect(t).toEqual([
      {
        name: 'A',
        comment: "A (test); it's small",
        columns: [{ name: 'id', type: 'int(5) unsigned', fullType: 'int(5) unsigned', nullable: false, comment: "It's the id" }],
        primaryKey: ['id'],
        foreignKeys: [],
      },
    ]);
  });

  it('refuses a table with no end', () => {
    expect(() => parseSchema('CREATE TABLE `A` (\n  `id` int NOT NULL,\nCREATE TABLE `B` (\n')).toThrow('Table A: its CREATE TABLE has no end.');
  });
});

describe('areas', () => {
  it('names every table of the schema once, and fails on a new one', () => {
    const tables = parseSchema(schema);
    expect(() => areaOf(tables)).not.toThrow();
    const extra = parseSchema('CREATE TABLE `Brand_new` (\n  `id` int NOT NULL,\n  PRIMARY KEY (`id`)\n);\n');
    expect(() => areaOf([...tables, ...extra])).toThrow('These tables are in no area: Brand_new.');
  });

});

describe('area diagrams', () => {
  const tables = parseSchema(schema);
  const laid = new Map<string, Diagram>();
  const diagram = async (id: string) => {
    if (!laid.has(id)) laid.set(id, await layoutArea(AREAS.find((a) => a.id === id)!, tables));
    return laid.get(id)!;
  };

  it.each(AREAS.map((a) => a.id))('%s: draws every foreign key as a line from its row to the key it points at', async (id) => {
    const d = await diagram(id);
    const area = AREAS.find((a) => a.id === id)!;
    const fks = tables.filter((t) => area.tables.includes(t.name)).flatMap((t) => t.foreignKeys.map((fk) => `${t.name}:${fk.name}`));
    expect(d.lines.map((l) => l.id).sort()).toEqual(fks.sort());
    const box = (name: string) => d.boxes.find((b) => b.name === name)!;
    for (const l of d.lines) {
      const from = box(l.from.table);
      expect(l.points[0], l.id).toEqual({ x: from.x + from.width, y: from.y + rowCenter(from.table!, l.from.column) });
      const to = box(l.to.table);
      const y = to.table ? to.y + rowCenter(to.table, l.to.column) : to.y + to.height / 2;
      expect(l.points.at(-1), l.id).toEqual({ x: to.x, y });
      for (const s of segments([l])) expect(s.a.x === s.b.x || s.a.y === s.b.y, `${l.id} bends only at right angles`).toBe(true);
    }
  });

  it.each(AREAS.map((a) => a.id))('%s: lines into the same key share one trunk and one end', async (id) => {
    const d = await diagram(id);
    const byTarget = new Map<string, typeof d.lines>();
    for (const l of d.lines) byTarget.set(l.targetPort, [...(byTarget.get(l.targetPort) ?? []), l]);
    for (const [port, lines] of byTarget) {
      expect(new Set(lines.map((l) => l.trunk)).size, port).toBe(1);
      expect(new Set(lines.map((l) => JSON.stringify(l.points.at(-1)))).size, port).toBe(1);
    }
  });

  it.each(AREAS.map((a) => a.id))('%s: different lines never run on top of or close beside each other', async (id) => {
    expectApart(await diagram(id));
  });

  it.each(AREAS.map((a) => a.id))('%s: every crossing of two different lines has a hop, and lines of one trunk meet at a dot', async (id) => {
    const d = await diagram(id);
    expectHops(d);
    expect(renderDiagram(d).match(/ A4 4 0 0 1 /g)?.length ?? 0).toBe(d.hops.length);
  });

  it("draws other areas' tables as name-only boxes", async () => {
    const d = await diagram('physics');
    expect(d.boxes.find((b) => b.name === 'Games')).toMatchObject({ table: null, widths: null });
    expect(d.boxes.find((b) => b.name === 'Items')?.table?.name).toBe('Items');
  });
});

describe('overview', () => {
  const tables = parseSchema(schema);

  it('puts every table in its area box, and the boxes never overlap', async () => {
    const o = await layoutOverview(tables);
    const placed = o.areas.flatMap((a) => a.tables.map((t) => ({ a, t })));
    expect(placed.map((p) => p.t.name).sort()).toEqual(tables.map((t) => t.name).sort());
    for (const { a, t } of placed) {
      expect(AREAS.find((x) => x.id === a.area.id)!.tables, t.name).toContain(t.name);
      expect(t.x >= a.x && t.y >= a.y && t.x + t.width <= a.x + a.width && t.y + t.height <= a.y + a.height, t.name).toBe(true);
    }
    for (const p of o.areas) {
      for (const q of o.areas) {
        if (p === q) continue;
        const apart = p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y;
        expect(apart, `${p.area.id} / ${q.area.id}`).toBe(true);
      }
    }
  });

  it('draws one line per linked pair of tables in an area, and names the areas each one points at', async () => {
    const o = await layoutOverview(tables);
    const areaOfTable = new Map(AREAS.flatMap((a) => a.tables.map((n) => [n, a.id] as const)));
    const pairs = new Set<string>();
    const pointsAt = new Map<string, Set<string>>();
    for (const t of tables) {
      for (const fk of t.foreignKeys) {
        const [from, to] = [areaOfTable.get(t.name)!, areaOfTable.get(fk.table)!];
        if (fk.table === t.name) continue;
        if (from === to) pairs.add(`${t.name}>${fk.table}`);
        else pointsAt.set(from, (pointsAt.get(from) ?? new Set()).add(to));
      }
    }
    expect(o.lines.map((l) => l.id).sort()).toEqual([...pairs].sort());
    for (const a of o.areas) {
      expect(a.pointsAt).toEqual(AREAS.filter((x) => pointsAt.get(a.area.id)?.has(x.id)).map((x) => x.title));
    }
    const svg = renderOverview(o);
    expect(svg).toContain(pointsAtText(o.areas.find((a) => a.area.id === 'chat')!.pointsAt));
    expect(svg).toContain('<a href="physics.svg">');
  });

  it('routes its lines like the area diagrams: right angles, trunks, hops, room between lines', async () => {
    const o = await layoutOverview(tables);
    for (const s of segments(o.lines)) expect(s.a.x === s.b.x || s.a.y === s.b.y, s.line).toBe(true);
    const byTarget = new Map<string, Set<number>>();
    for (const l of o.lines) byTarget.set(l.targetPort, (byTarget.get(l.targetPort) ?? new Set()).add(l.trunk));
    for (const [port, trunks] of byTarget) expect(trunks.size, port).toBe(1);
    expectApart(o);
    expectHops(o);
  });
});
