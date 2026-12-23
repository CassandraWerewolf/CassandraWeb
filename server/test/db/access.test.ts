// What each account may do, generated from the procedure files' Access lines
// (docs/rebuild/procedures.md, "Accounts"). A new procedure is covered here
// without writing a test.
//
// Refused calls and refused table access never run anything, so they are
// checked on real data too. Calling an allowed routine (with NULL arguments)
// happens only on the test data.

import type { Connection, RowDataPacket } from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_ACCOUNTS } from '../../src/db/callProc.ts';
import { loadRoutineFiles, type RoutineFile } from '../../src/db/procedure-files.ts';
import { PROCEDURES_DIR, connectAs, db, errnoOf, rootQuery, withFixtures } from './helpers.ts';

const ER_PROCACCESS_DENIED = 1370;
const ER_TABLEACCESS_DENIED = 1142;

const { files, errors } = loadRoutineFiles(PROCEDURES_DIR);
const q = (name: string) => `\`${db.database}\`.\`${name}\``;

/** NULL for every parameter: CALL `db`.`p`(NULL, …) or SELECT `db`.`f`(NULL, …). */
async function callSql(): Promise<Map<string, string>> {
  const params = await rootQuery<{ name: string; n: number }>(
    `SELECT SPECIFIC_NAME AS name, COUNT(*) AS n
       FROM information_schema.PARAMETERS
      WHERE SPECIFIC_SCHEMA = ? AND ORDINAL_POSITION > 0 -- 0 is a function's return value
      GROUP BY SPECIFIC_NAME`,
    [db.database],
  );
  const counts = new Map(params.map((p) => [p.name.toLowerCase(), Number(p.n)]));
  return new Map(
    files.map((f) => {
      const args = Array<string>(counts.get(f.name.toLowerCase()) ?? 0).fill('NULL').join(', ');
      return [f.name, f.kind === 'PROCEDURE' ? `CALL ${q(f.name)}(${args})` : `SELECT ${q(f.name)}(${args})`];
    }),
  );
}

describe('the procedure files', () => {
  it('load without problems', () => {
    expect(errors).toEqual([]);
  });

  it('are all deployed and up to date (npm run db:procedures)', async () => {
    const recorded = await rootQuery<{ name: string; sha: string }>('SELECT name, LOWER(HEX(sha256)) AS sha FROM Schema_procedures');
    const shas = new Map(recorded.map((r) => [r.name.toLowerCase(), r.sha]));
    const stale = files.filter((f) => shas.get(f.name.toLowerCase()) !== f.sha256.toString('hex')).map((f) => f.path);
    expect(stale).toEqual([]);
  });
});

const tables = await rootQuery<{ name: string; type: string }>(
  'SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME',
  [db.database],
);
const calls = await callSql();

describe.each(DB_ACCOUNTS)('cassy_%s', (account) => {
  let conn: Connection;
  beforeAll(async () => {
    conn = await connectAs(account);
  });
  afterAll(async () => {
    await conn.end();
  });

  const granted = files.filter((f) => f.access.includes(account));
  const refused = files.filter((f) => !f.access.includes(account));

  it('sees exactly the routines granted to it', async () => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT ROUTINE_NAME AS name FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ? ORDER BY ROUTINE_NAME',
      [db.database],
    );
    expect(rows.map((r) => String(r.name).toLowerCase()).sort()).toEqual(granted.map((f) => f.name.toLowerCase()).sort());
  });

  if (refused.length > 0) {
    it.each(refused.map((f): [string, RoutineFile] => [f.name, f]))('is refused %s', async (_name, f) => {
      expect(await errnoOf(conn.query(calls.get(f.name) ?? ''))).toBe(ER_PROCACCESS_DENIED);
    });
  }

  if (granted.length > 0) {
    it.runIf(withFixtures).each(granted.map((f): [string, RoutineFile] => [f.name, f]))('may call %s', async (_name, f) => {
      // Any answer but "denied" will do: with NULL arguments a procedure may refuse.
      expect(await errnoOf(conn.query(calls.get(f.name) ?? ''))).not.toBe(ER_PROCACCESS_DENIED);
    });
  }

  it('can neither read nor write any table or view', async () => {
    const allowed: string[] = [];
    for (const t of tables) {
      if ((await errnoOf(conn.query(`SELECT 1 FROM ${q(t.name)} LIMIT 0`))) !== ER_TABLEACCESS_DENIED) allowed.push(`SELECT ${t.name}`);
      if ((await errnoOf(conn.query(`INSERT INTO ${q(t.name)} () VALUES ()`))) !== ER_TABLEACCESS_DENIED) allowed.push(`INSERT ${t.name}`);
    }
    expect(tables.length).toBeGreaterThan(40);
    expect(allowed).toEqual([]);
  });
});
