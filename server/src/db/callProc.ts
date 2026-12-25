// The only route from Node to the database: one prepared CALL per request,
// as one of the per-level accounts (docs/rebuild/procedures.md).
//
//   configureDb({ host, port, database, passwords })   once, at start-up
//   callProc('guest', 'games_signups')                  rows of the first result set
//   callProc('player', 'game_delete', [userId, gameId])
//   closeDb()                                           at shutdown
//
// Datetimes are stored in US Central (BGG time); every DATETIME and TIMESTAMP
// value comes back as a UTC ISO string ("2026-12-23T19:31:19Z"). Other values
// come as the driver gives them: numbers, TIME and DATE as text, and JSON
// values (JSON_ARRAYAGG, JSON_OBJECT) already parsed; each procedure's schema
// checks their shape.

import mysql, { type FieldPacket, type Pool, type PoolOptions, type RowDataPacket } from 'mysql2/promise';

/** The database accounts Node logs in as (cassy_<name>), one per level plus the jobs service and the live stream. */
export const DB_ACCOUNTS = ['guest', 'player', 'staff', 'admin', 'jobs', 'live'] as const;
/** A database account: guest, player, staff, admin, jobs or live. */
export type DbAccount = (typeof DB_ACCOUNTS)[number];

/** A value a procedure parameter can take (undefined is sent as NULL). */
export type ProcParam = string | number | bigint | boolean | Date | Buffer | null | undefined;

/** The time zone the database stores datetimes in. */
export const DB_TIME_ZONE = 'America/Chicago';

/** How to reach the database, and each account's password. */
export interface DbConfig {
  host?: string;
  port?: number;
  socketPath?: string;
  database: string;
  /** Password per account; an account without one can't be used. */
  passwords: Partial<Record<DbAccount, string>>;
  /** Connections per account (default 10). */
  connectionLimit?: number;
}

/** A refusal the procedure raised on purpose: SIGNAL SQLSTATE '45000' with a code. */
export class ProcRefusal extends Error {
  constructor(
    readonly procedure: string,
    readonly code: string,
  ) {
    super(`${procedure}: ${code}`);
    this.name = 'ProcRefusal';
  }
}

/** A foreign key refused the change (MariaDB 1451/1452): the procedure missed a related row. A bug; the API answers 409. */
export class ProcConflict extends Error {
  constructor(
    readonly procedure: string,
    readonly errno: number,
    readonly detail: string,
  ) {
    super(`${procedure}: foreign key conflict (${errno})`);
    this.name = 'ProcConflict';
  }
}

let config: DbConfig | undefined;
const pools = new Map<DbAccount, Pool>();

/**
 * Sets the database settings, once at start-up, before the first {@link callProc}.
 * @throws Error if pools are open (call {@link closeDb} first).
 */
export function configureDb(next: DbConfig): void {
  if (pools.size > 0) throw new Error('configureDb: close the pools first (closeDb)');
  config = next;
}

/** Closes every account's connection pool (at shutdown, and in tests). */
export async function closeDb(): Promise<void> {
  const open = [...pools.values()];
  pools.clear();
  await Promise.all(open.map((p) => p.end()));
}

/**
 * The connection pool of an account, made on first use.
 * @throws Error when the database isn't configured or the account has no password.
 */
function pool(account: DbAccount): Pool {
  const existing = pools.get(account);
  if (existing) return existing;
  if (!config) throw new Error('callProc: configureDb was never called');
  const password = config.passwords[account];
  if (password === undefined) throw new Error(`callProc: no password configured for cassy_${account}`);
  const opts: PoolOptions = {
    user: `cassy_${account}`,
    password,
    database: config.database,
    connectionLimit: config.connectionLimit ?? 10,
    multipleStatements: false,
    dateStrings: true,
    supportBigNumbers: true,
    charset: 'UTF8MB4_GENERAL_CI',
  };
  if (config.socketPath) opts.socketPath = config.socketPath;
  else {
    opts.host = config.host ?? '127.0.0.1';
    opts.port = config.port ?? 3306;
  }
  const created = mysql.createPool(opts);
  // The rebuilt schema's collation, on every new connection.
  created.pool.on('connection', (conn) => {
    conn.query('SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci');
  });
  pools.set(account, created);
  return created;
}

const NAME = /^[a-z][a-z0-9_]*$/;
// mysql2 column type codes: TIMESTAMP 7, DATETIME 12 (and their *2 forms 17, 18).
const DATETIME_TYPES = new Set([7, 12, 17, 18]);

/** Calls procedure `name` as `account` with `params`; returns the first result set's rows. */
export async function callProc<Row extends object = Record<string, unknown>>(
  account: DbAccount,
  name: string,
  params: readonly ProcParam[] = [],
): Promise<Row[]> {
  if (!NAME.test(name)) throw new Error(`callProc: bad procedure name "${name}"`);
  const sql = `CALL ${name}(${params.map(() => '?').join(', ')})`;
  let results: unknown;
  let fields: unknown;
  try {
    [results, fields] = await pool(account).execute(sql, params.map((p) => p ?? null));
  } catch (err) {
    throw translate(name, err);
  }
  // A CALL answers with its result sets followed by a status packet.
  if (!Array.isArray(results) || !Array.isArray(results[0])) return [];
  const rows = results[0] as RowDataPacket[];
  const columns = (Array.isArray(fields) ? (fields[0] as FieldPacket[] | undefined) : undefined) ?? [];
  const dateColumns = columns.filter((f) => DATETIME_TYPES.has(f.columnType ?? f.type ?? -1)).map((f) => f.name);
  if (dateColumns.length > 0) {
    for (const row of rows) {
      for (const c of dateColumns) {
        const v = row[c];
        if (typeof v === 'string') row[c] = centralToUtcIso(v);
      }
    }
  }
  return rows as Row[];
}

/** "2026-12-23 13:31:19" in US Central → "2026-12-23T19:31:19Z". */
export function centralToUtcIso(value: string): string {
  return Temporal.PlainDateTime.from(value.replace(' ', 'T'))
    .toZonedDateTime(DB_TIME_ZONE, { disambiguation: 'compatible' })
    .toInstant()
    .toString();
}

/**
 * Turns a driver error into ours: a SIGNAL from a procedure becomes ProcRefusal, a foreign key failure ProcConflict; anything else is passed on.
 */
function translate(procedure: string, err: unknown): unknown {
  const e = err as { errno?: number; sqlState?: string; sqlMessage?: string };
  if (e.errno === 1644 && e.sqlState === '45000' && e.sqlMessage) return new ProcRefusal(procedure, e.sqlMessage);
  if (e.errno === 1451 || e.errno === 1452) return new ProcConflict(procedure, e.errno, e.sqlMessage ?? '');
  return err;
}
