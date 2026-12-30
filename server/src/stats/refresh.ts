// Works out every Fun Statistic now (procedure stats_refresh, as the jobs
// account). The jobs service runs it once a day (src/jobs/daily.ts); by hand:
//
//   npm run stats:refresh            on the database the CASSY_DB_* settings name,
//                                    with CASSY_DB_PASSWORD_JOBS (or _FILE)
//   npm run db:copy -- stats         on the real-data copy on this Mac (scripts/db-copy.sh)
//
// Prints each stat's number, row count and time; no data. The password is
// never printed. Exit codes: 0 done, 1 the database refused, 2 bad setup.

import { z } from 'zod';
import { secret } from '../api/config.ts';
import { callProc, closeDb, configureDb, type DbConfig } from '../db/callProc.ts';

const Row = z.object({ stat_id: z.number(), title: z.string(), row_count: z.coerce.number(), took_ms: z.coerce.number() });

/**
 * Runs stats_refresh as the jobs account and prints each stat's time.
 * @returns The exit code: 0 done, 1 the database refused, 2 bad setup.
 */
async function main(argv: string[]): Promise<number> {
  if (argv.length > 0) {
    console.error('usage: npm run stats:refresh (on the real-data copy: npm run db:copy -- stats)');
    return 2;
  }
  const problems: string[] = [];
  const password = secret(process.env, 'CASSY_DB_PASSWORD_JOBS', problems);
  if (!password) problems.push('CASSY_DB_PASSWORD_JOBS (or CASSY_DB_PASSWORD_JOBS_FILE) is missing');
  if (problems.length > 0 || !password) {
    console.error(problems.join('\n'));
    return 2;
  }
  const db: DbConfig = { database: process.env.CASSY_DB_NAME || 'werewolf', passwords: { jobs: password }, connectionLimit: 1 };
  if (process.env.CASSY_DB_SOCKET) db.socketPath = process.env.CASSY_DB_SOCKET;
  else {
    db.host = process.env.CASSY_DB_HOST || '127.0.0.1';
    db.port = Number(process.env.CASSY_DB_PORT || 3306);
  }
  configureDb(db);
  const started = Date.now();
  try {
    const rows = (await callProc('jobs', 'stats_refresh')).map((r) => Row.parse(r));
    for (const r of rows) console.log(`stat ${String(r.stat_id).padStart(2)}  ${String(r.row_count).padStart(6)} rows  ${r.took_ms} ms`);
    console.log(`done: ${rows.length} stats in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    return 0;
  } catch (error) {
    console.error(`stats_refresh failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    await closeDb();
  }
}

process.exitCode = await main(process.argv.slice(2));
