// The data model diagrams (src/erd/, docs/rebuild/erd/).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../../src/erd/areas.ts';
import { areaDot, areaOf, buildErd, ERD_DIR, SCHEMA_FILE } from '../../src/erd/diagram.ts';
import { parseSchema } from '../../src/erd/schema.ts';

const schema = readFileSync(SCHEMA_FILE, 'utf8');

describe('docs/rebuild/erd', () => {
  it('matches the schema file (run npm run erd after changing sql/werewolf_schema.sql)', async () => {
    const files = await buildErd(schema);
    const committed = readdirSync(ERD_DIR).sort();
    expect(committed).toEqual(files.map((f) => f.name).sort());
    for (const f of files) expect(readFileSync(join(ERD_DIR, f.name), 'utf8'), f.name).toBe(f.content);
  });
});

describe('parseSchema', () => {
  const tables = parseSchema(schema);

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

  it("draws other areas' tables as gray boxes and a nullable foreign key dashed", () => {
    const dot = areaDot(AREAS.find((a) => a.id === 'physics')!, parseSchema(schema));
    expect(dot).toContain('"Games" [shape=box');
    expect(dot).toMatch(/"Items":"loc_id_out":e -> "Locations":"id_in":w \[tooltip="[^"]*", style=dashed\]/);
    expect(dot).toMatch(/"Item_orders":"item_id_out":e -> "Items":"id_in":w \[tooltip="[^"]*"\]/);
  });
});
