// Shared helpers for the database tests.
import { resolve } from 'node:path';
import mysql, { type Connection, type RowDataPacket } from 'mysql2/promise';
import { afterAll, beforeAll, inject } from 'vitest';
import { adminConnectionOptions } from '../../src/db/admin-connection.ts';
import { closeDb, configureDb, type DbAccount } from '../../src/db/callProc.ts';

/** The test database this run set up (test/db/setup.ts): mode, connection and account passwords. */
export const db = inject('db');

/** True when the test data is loaded; tests that need it or change data run only then. */
export const withFixtures = db.mode === 'fixtures';

/** The sql/procedures folder. */
export const PROCEDURES_DIR = resolve(import.meta.dirname, '../../../sql/procedures');

/** Sets callProc up with the run's account passwords for the tests in this file. */
export function useCallProc(): void {
  beforeAll(() => {
    const cfg: Parameters<typeof configureDb>[0] = { database: db.database, passwords: db.passwords, connectionLimit: 2 };
    if (db.socketPath) cfg.socketPath = db.socketPath;
    if (db.host) cfg.host = db.host;
    if (db.port) cfg.port = db.port;
    configureDb(cfg);
  });
  afterAll(closeDb);
}

/**
 * A plain connection as one account, with no default database (an account
 * with no grants can't open it), for checks callProc can't make: refusals,
 * what the account can see, functions.
 */
export async function connectAs(account: DbAccount): Promise<Connection> {
  const opts: mysql.ConnectionOptions = { user: `cassy_${account}`, password: db.passwords[account], supportBigNumbers: true };
  if (db.socketPath) opts.socketPath = db.socketPath;
  if (db.host) opts.host = db.host;
  if (db.port) opts.port = db.port;
  return mysql.createConnection(opts);
}

/** A root query, to look at the data around a test. */
export async function rootQuery<T = RowDataPacket>(sql: string, params: unknown[] = []): Promise<T[]> {
  const conn = await mysql.createConnection({ ...adminConnectionOptions(), dateStrings: true });
  try {
    const [rows] = await conn.query<RowDataPacket[]>(sql, params);
    return rows as T[];
  } finally {
    await conn.end();
  }
}

/** The MariaDB error number of a failed promise, or 'no error'. */
export async function errnoOf(p: Promise<unknown>): Promise<number | 'no error'> {
  try {
    await p;
    return 'no error';
  } catch (err) {
    const errno = (err as { errno?: number }).errno;
    if (typeof errno !== 'number') throw err;
    return errno;
  }
}
