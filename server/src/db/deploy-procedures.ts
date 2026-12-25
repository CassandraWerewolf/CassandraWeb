// Installs the routines in sql/procedures/ and brings their EXECUTE grants in
// line with each file's Access line (docs/rebuild/procedures.md, "Deploying").
//
//   npm run db:procedures                  apply
//   npm run db:procedures -- --check       only report; exit 1 if anything is out of date
//   npm run db:procedures -- --drop-orphans  also drop routines owned by cassy_owner that have no file
//   npm run db:procedures -- --dir <path>  read the files from another folder (tests)
//   npm run db:procedures -- --vm          deploy to the dev VM's database, the root password
//                                          staying on the VM (scripts/deploy-procedures-vm.sh;
//                                          with --check or --drop-orphans too)
//
// Connection: the CASSY_DB_* environment variables (admin-connection.ts).
// The password is never printed.
//
// Exit codes: 0 done (or nothing to do), 1 out of date (--check) or a
// database error part-way (re-running is safe), 2 bad files or setup: nothing changed.

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { type Connection, type RowDataPacket } from 'mysql2/promise';
import { adminConnectionOptions } from './admin-connection.ts';
import { ACCOUNTS, OWNER, loadRoutineFiles, type Account, type RoutineFile, type RoutineKind } from './procedure-files.ts';

const SQL_MODE = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
const LOCK = 'cassy_procedure_deploy';
const PRIV_SQL: Record<string, string> = { Execute: 'EXECUTE', 'Alter Routine': 'ALTER ROUTINE', Grant: 'GRANT OPTION' };

class SetupError extends Error {}

/** Set once the first change is sent, so an error message can say whether anything changed. */
let changing = false;

interface Options {
  check: boolean;
  dropOrphans: boolean;
  dir: string;
}

/**
 * Reads the command line: --check, --drop-orphans and --dir.
 * @throws SetupError for an unknown argument.
 */
function parseArgs(argv: string[]): Options {
  const here = dirname(fileURLToPath(import.meta.url));
  const opts: Options = { check: false, dropOrphans: false, dir: resolve(here, '../../../sql/procedures') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') opts.check = true;
    else if (a === '--drop-orphans') opts.dropOrphans = true;
    else if (a === '--dir' && argv[i + 1]) opts.dir = resolve(argv[++i] ?? '');
    else throw new SetupError(`unknown argument: ${a}`);
  }
  return opts;
}

interface DbRoutine { name: string; kind: RoutineKind; definer: string }
interface DbRecord { name: string; kind: RoutineKind; path: string; sha256: Buffer }
interface DbGrant { user: string; host: string; name: string; kind: RoutineKind; privs: string[] }

/** A routine name as MariaDB compares them (case ignored). */
const key = (name: string) => name.toLowerCase();
/** The database user of an account. */
const accountUser = (a: Account) => `cassy_${a}`;

/** Runs a query and returns its rows. */
async function rows<T>(db: Connection, sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await db.query<RowDataPacket[]>(sql, params);
  return result as T[];
}

/** The routine grants in a schema (mysql.procs_priv). */
async function readGrants(db: Connection, schema: string): Promise<DbGrant[]> {
  const list = await rows<{ User: string; Host: string; Routine_name: string; Routine_type: RoutineKind; Proc_priv: string }>(
    db,
    'SELECT User, Host, Routine_name, Routine_type, Proc_priv FROM mysql.procs_priv WHERE Db = ?',
    [schema],
  );
  return list.map((g) => ({
    user: g.User,
    host: g.Host,
    name: g.Routine_name,
    kind: g.Routine_type,
    privs: g.Proc_priv === '' ? [] : g.Proc_priv.split(','),
  }));
}

type GrantChange = { op: 'grant' | 'revoke'; privs: string[]; kind: RoutineKind; name: string; user: string; host: string };

/** The grant and revoke statements that make the routines' grants match the files. */
function grantChanges(files: RoutineFile[], grants: DbGrant[], hosts: Map<string, string>, present: Set<string>): GrantChange[] {
  const changes: GrantChange[] = [];
  for (const f of files) {
    const wanted = new Set(f.access.map(accountUser));
    const have = grants.filter((g) => key(g.name) === key(f.name) && g.kind === f.kind);
    for (const g of have) {
      const extra = g.privs.filter((p) => !(wanted.has(g.user) && p === 'Execute'));
      if (extra.length > 0) changes.push({ op: 'revoke', privs: extra, kind: f.kind, name: f.name, user: g.user, host: g.host });
    }
    for (const a of f.access) {
      const user = accountUser(a);
      const host = hosts.get(user) ?? '%';
      // A routine about to be created has no grants yet; one that exists may.
      const ok = present.has(key(f.name)) && have.some((g) => g.user === user && g.host === host && g.privs.includes('Execute'));
      if (!ok) changes.push({ op: 'grant', privs: ['Execute'], kind: f.kind, name: f.name, user, host });
    }
  }
  return changes;
}

/** The GRANT or REVOKE statement for one change. */
function grantSql(c: GrantChange, schema: string): string {
  const privs = c.privs.map((p) => PRIV_SQL[p] ?? p).join(', ');
  const target = `${c.kind} ${mysql.escapeId(schema)}.${mysql.escapeId(c.name)}`;
  const who = `${mysql.escape(c.user)}@${mysql.escape(c.host)}`;
  return c.op === 'grant' ? `GRANT ${privs} ON ${target} TO ${who}` : `REVOKE ${privs} ON ${target} FROM ${who}`;
}

/**
 * Checks the files, then deploys the routines and grants (or only reports, with --check).
 * @returns The exit code: 0 done, 1 out of date or a database error part-way, 2 bad files or setup.
 */
async function main(): Promise<number> {
  const opts = parseArgs(process.argv.slice(2));

  // 1. The files. Any problem stops the run before it connects.
  const { files, errors } = loadRoutineFiles(opts.dir);
  if (errors.length > 0) {
    for (const e of errors) console.error(`error   ${e}`);
    console.error(`${errors.length} problem(s) in ${opts.dir}; nothing changed.`);
    return 2;
  }

  const conn = adminConnectionOptions();
  const schema = conn.database;
  const db = await mysql.createConnection(conn).catch((err: unknown) => {
    const e = err as { code?: string; message?: string };
    throw new SetupError(`can't connect to the database (${e.code ?? e.message ?? 'unknown error'})`);
  });
  try {
    await db.query('SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci');
    await db.query('SET SESSION sql_mode = ?', [SQL_MODE]);
    const [lock] = await rows<{ got: number | null }>(db, 'SELECT GET_LOCK(?, 0) AS got', [LOCK]);
    if (lock?.got !== 1) throw new SetupError('another procedure deploy is running');

    // 2. What the database has.
    const routines = new Map(
      (await rows<DbRoutine>(
        db,
        'SELECT ROUTINE_NAME AS name, ROUTINE_TYPE AS kind, DEFINER AS definer FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?',
        [schema],
      )).map((r) => [key(r.name), r]),
    );
    const records = new Map(
      (await rows<DbRecord>(db, 'SELECT name, kind, path, sha256 FROM Schema_procedures')).map((r) => [key(r.name), r]),
    );
    const hosts = new Map<string, string>();
    const accountRows = await rows<{ User: string; Host: string }>(
      db,
      'SELECT User, Host FROM mysql.global_priv WHERE User IN (?)',
      [ACCOUNTS.map(accountUser)],
    );
    for (const a of ACCOUNTS.map(accountUser)) {
      const found = accountRows.filter((r) => r.User === a);
      if (found.length > 1) throw new SetupError(`account ${a} exists for ${found.length} hosts; expected one`);
      if (found[0]) hosts.set(a, found[0].Host);
    }

    // 3. The plan. Problems here also stop the run before any change.
    const problems: string[] = [];
    for (const f of files) {
      for (const a of f.access) if (!hosts.has(accountUser(a))) problems.push(`${f.path}: account ${accountUser(a)} doesn't exist (rebuild migration 19)`);
      const r = routines.get(key(f.name));
      if (r && r.definer !== OWNER) problems.push(`${f.path}: ${r.kind.toLowerCase()} ${r.name} already exists and runs as ${r.definer}, not ${OWNER}; it isn't ours to replace`);
    }
    if (problems.length > 0) {
      for (const p of problems) console.error(`error   ${p}`);
      console.error('nothing changed.');
      return 2;
    }

    type Create = { file: RoutineFile; reason: string; dropKind?: RoutineKind };
    const creates: Create[] = [];
    const moves: RoutineFile[] = [];
    for (const f of files) {
      const r = routines.get(key(f.name));
      const rec = records.get(key(f.name));
      let reason = '';
      if (!r) reason = rec ? 'missing from the database' : 'new';
      else if (r.kind !== f.kind) reason = `was a ${r.kind.toLowerCase()}`;
      else if (!rec) reason = 'not recorded in Schema_procedures';
      else if (!Buffer.from(rec.sha256).equals(f.sha256) || rec.kind !== f.kind) reason = 'changed';
      if (reason) creates.push(r && r.kind !== f.kind ? { file: f, reason, dropKind: r.kind } : { file: f, reason });
      else if (rec && rec.path !== f.path) moves.push(f);
    }
    const fileNames = new Set(files.map((f) => key(f.name)));
    const orphanRoutines = [...routines.values()].filter((r) => r.definer === OWNER && !fileNames.has(key(r.name)));
    const orphanRecords = [...records.values()].filter((r) => !fileNames.has(key(r.name)));
    const present = new Set([...routines.keys()].filter((k) => !creates.some((c) => key(c.file.name) === k && c.dropKind)));
    const plannedGrants = grantChanges(files, await readGrants(db, schema), hosts, present);

    for (const c of creates) console.log(`create  ${c.file.path} (${c.file.kind.toLowerCase()} ${c.file.name}: ${c.reason})`);
    for (const f of moves) console.log(`record  ${f.path} (${f.name} moved from ${records.get(key(f.name))?.path})`);
    for (const r of orphanRoutines) console.log(`orphan  ${r.kind.toLowerCase()} ${r.name}: runs as ${OWNER} but has no file${opts.dropOrphans ? ' (dropping)' : ' (kept; --drop-orphans drops it)'}`);
    for (const r of orphanRecords) if (!routines.has(key(r.name))) console.log(`orphan  Schema_procedures row ${r.name}: no file and no routine${opts.dropOrphans ? ' (removing)' : ''}`);
    for (const g of plannedGrants) console.log(`${g.op.padEnd(7)} ${g.privs.map((p) => PRIV_SQL[p] ?? p).join(', ')} on ${g.name} ${g.op === 'grant' ? 'to' : 'from'} ${g.user}`);

    const orphanCount = orphanRoutines.length + orphanRecords.filter((r) => !routines.has(key(r.name))).length;
    const pending = creates.length + moves.length + plannedGrants.length + (opts.dropOrphans ? orphanCount : 0);
    if (opts.check) {
      console.log(pending === 0 ? `up to date: ${files.length} routines.` : `out of date: ${pending} change(s) waiting.`);
      return pending === 0 ? 0 : 1;
    }

    // 4. Apply. Each step is safe to repeat if a later one fails.
    changing = true;
    for (const c of creates) {
      if (c.dropKind) await db.query(`DROP ${c.dropKind} IF EXISTS ${mysql.escapeId(schema)}.${mysql.escapeId(c.file.name)}`);
      await db.query(c.file.statement);
      await db.query(
        `INSERT INTO Schema_procedures (name, kind, path, sha256) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE kind = VALUES(kind), path = VALUES(path), sha256 = VALUES(sha256), deployed_at = NOW()`,
        [c.file.name, c.file.kind, c.file.path, c.file.sha256],
      );
    }
    for (const f of moves) await db.query('UPDATE Schema_procedures SET path = ? WHERE name = ?', [f.path, f.name]);
    if (opts.dropOrphans) {
      for (const r of orphanRoutines) {
        await db.query(`DROP ${r.kind} IF EXISTS ${mysql.escapeId(schema)}.${mysql.escapeId(r.name)}`);
        await db.query('DELETE FROM Schema_procedures WHERE name = ?', [r.name]);
      }
      for (const r of orphanRecords) await db.query('DELETE FROM Schema_procedures WHERE name = ?', [r.name]);
    }
    // Grants: read again, since re-creating a routine may have changed them.
    const allPresent = new Set(files.map((f) => key(f.name)));
    const applied = grantChanges(files, await readGrants(db, schema), hosts, allPresent);
    for (const g of applied) await db.query(grantSql(g, schema));

    const grants = applied.filter((g) => g.op === 'grant').length;
    const revokes = applied.length - grants;
    console.log(
      `done: ${files.length} routines; ${creates.length} created, ${grants} granted, ${revokes} revoked` +
        (orphanCount ? `, ${orphanCount} orphan(s) ${opts.dropOrphans ? 'dropped' : 'kept'}` : '') + '.',
    );
    return 0;
  } finally {
    await db.query('SELECT RELEASE_LOCK(?)', [LOCK]).catch(() => undefined);
    await db.end();
  }
}

/** --vm: the work happens on the VM (scripts/deploy-procedures-vm.sh), not here. */
function onVm(args: string[]): number {
  const script = resolve(dirname(fileURLToPath(import.meta.url)), '../../scripts/deploy-procedures-vm.sh');
  const run = spawnSync('bash', [script, ...args.filter((a) => a !== '--vm')], { stdio: 'inherit' });
  return run.status ?? 1;
}

(process.argv.includes('--vm') ? Promise.resolve(onVm(process.argv.slice(2))) : main()).then(
  (code) => process.exit(code),
  (err: unknown) => {
    if (err instanceof SetupError) {
      console.error(`error   ${err.message}; nothing changed.`);
      process.exit(2);
    }
    const e = err as { code?: string; sqlMessage?: string; message?: string };
    console.error(`error   ${e.code ? `${e.code}: ` : ''}${e.sqlMessage ?? e.message ?? String(err)}`);
    console.error(changing ? 'stopped part-way; running it again is safe.' : 'nothing changed.');
    process.exit(changing ? 1 : 2);
  },
);
