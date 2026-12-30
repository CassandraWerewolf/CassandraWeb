// Global setup for the database tests (vitest.db.config.ts).
//
// CASSY_TEST_MODE says what the database is:
//   fixtures  a throwaway database with server/test/fixtures/fixtures.sql
//             loaded; every test runs, including the ones that change data.
//   real      a copy of the real data (npm run db:copy); only read-only tests run.
// The marker table Test_fixture_marker must exist in fixtures mode and must
// not in real mode, so a test that changes data can't run on real data.
//
// The six login accounts get a random password for the run (never printed)
// and are unlocked; afterwards each gets back exactly what it had before (its
// password hash and lock), so passwords set for the development API survive a
// run. The root connection comes from the CASSY_DB_* variables
// (src/db/admin-connection.ts).

import { randomBytes } from 'node:crypto';
import mysql, { type RowDataPacket } from 'mysql2/promise';
import type { TestProject } from 'vitest/node';
import { adminConnectionOptions } from '../../src/db/admin-connection.ts';
import { DB_ACCOUNTS, type DbAccount } from '../../src/db/callProc.ts';

/** What the test database is: a throwaway one with the fixtures, or a copy of the real data. */
export type TestMode = 'fixtures' | 'real';

/**
 * What the global setup hands every test file (`inject('db')`): the mode, how to connect, and this run's account passwords.
 */
export interface TestDb {
  mode: TestMode;
  database: string;
  host?: string;
  port?: number;
  socketPath?: string;
  passwords: Record<DbAccount, string>;
}

declare module 'vitest' {
  /** What the global setup hands the test files: `inject('db')`. */
  export interface ProvidedContext {
    db: TestDb;
  }
}

/**
 * Checks that the database matches CASSY_TEST_MODE, gives the login accounts a random password for the run and unlocks them.
 *
 * @param project - The vitest project, to provide `db` to the tests.
 * @returns A teardown that puts each account's password and lock back.
 * @throws When the mode is unset, or the marker table says the database is not what the mode claims.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const mode = process.env.CASSY_TEST_MODE;
  if (mode !== 'fixtures' && mode !== 'real') throw new Error('Set CASSY_TEST_MODE to "fixtures" or "real" (see test/db/setup.ts).');

  const opts = adminConnectionOptions();
  const root = await mysql.createConnection(opts);
  const [marker] = await root.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Test_fixture_marker'",
    [opts.database],
  );
  const hasMarker = Number(marker[0]?.n) === 1;
  if (mode === 'fixtures' && !hasMarker) {
    await root.end();
    throw new Error('CASSY_TEST_MODE=fixtures, but this database has no Test_fixture_marker table: it is not a test database. Nothing was changed.');
  }
  if (mode === 'real' && hasMarker) {
    await root.end();
    throw new Error('CASSY_TEST_MODE=real, but this database has the test data loaded. Nothing was changed.');
  }

  // What each account has now, to put back afterwards: plugin, password hash, lock.
  const [found] = await root.query<RowDataPacket[]>(
    `SELECT User, Host, JSON_VALUE(Priv, '$.plugin') AS plugin,
            JSON_VALUE(Priv, '$.authentication_string') AS hash,
            JSON_VALUE(Priv, '$.account_locked') = 1 AS locked
       FROM mysql.global_priv WHERE User IN (?)`,
    [DB_ACCOUNTS.map((a) => `cassy_${a}`)],
  );
  const accounts = DB_ACCOUNTS.map((a) => {
    const rows = found.filter((r) => r.User === `cassy_${a}`);
    const row = rows[0];
    if (rows.length !== 1 || !row) throw new Error(`Expected one cassy_${a} account, found ${rows.length} (rebuild migration 19).`);
    const plugin = String(row.plugin ?? 'mysql_native_password');
    if (!/^[a-z0-9_]+$/.test(plugin)) throw new Error(`cassy_${a}: unexpected authentication plugin`);
    return { account: a, user: `cassy_${a}`, host: String(row.Host), plugin, hash: String(row.hash ?? ''), locked: Number(row.locked) === 1 };
  });

  const passwords = {} as Record<DbAccount, string>;
  for (const a of accounts) {
    passwords[a.account] = randomBytes(24).toString('base64url');
    await root.query('ALTER USER ?@? IDENTIFIED BY ? ACCOUNT UNLOCK', [a.user, a.host, passwords[a.account]]);
  }
  await root.end();

  const db: TestDb = { mode, database: opts.database, passwords };
  if (opts.socketPath) db.socketPath = opts.socketPath;
  if (opts.host) db.host = opts.host;
  if (opts.port) db.port = opts.port;
  project.provide('db', db);

  return async () => {
    const again = await mysql.createConnection(opts);
    for (const a of accounts) {
      await again.query(`ALTER USER ?@? IDENTIFIED VIA ${a.plugin} USING ? ACCOUNT ${a.locked ? 'LOCK' : 'UNLOCK'}`, [a.user, a.host, a.hash]);
    }
    await again.end();
  };
}
