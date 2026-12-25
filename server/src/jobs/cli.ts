// The jobs CLI (phase 6): the jobs service itself, and one-off jobs an admin
// runs by hand.
//
//   npm run jobs -- run
//       the jobs service: a collector round, then a 60 s pause, until TERM or
//       INT (src/jobs/service.ts); Fun Statistics once an hour
//   npm run jobs -- collect <game>
//       fetch the game's thread from BGG now, due or not, save its new posts
//       and scan them for votes (one collector round for that game)
//   npm run jobs -- scan-votes <game> [--perl] [--up-to <article>]
//       scan the game's new posts for votes now (--perl: exactly as the old
//       Perl did, for comparisons; --up-to: read no post after that one)
//   npm run jobs -- reset-votes <game>
//       delete the game's collected posts, votes, tally and day log and set
//       it back to night 0, so it is fetched and scanned again from the start
//       (was bin/init_votes.sh)
//   npm run jobs -- rescan <game>
//       make the collector fetch the game in its next round (was bin/force_scan.sh)
//
// Settings, from the environment (server/.env in development):
//   CASSY_DB_HOST / CASSY_DB_PORT (127.0.0.1 / 3306) or CASSY_DB_SOCKET
//   CASSY_DB_NAME                 (werewolf)
//   CASSY_DB_PASSWORD_JOBS        cassy_jobs's password, or CASSY_DB_PASSWORD_JOBS_FILE
//   BGG_API_TOKEN                 BGG's XML API token, or BGG_API_TOKEN_FILE (run, collect)
//   CASSY_HEARTBEAT_URL           optional (run): Better Stack's heartbeat, pinged after each round
// Passwords and the token are never printed. Output: counts and ids only.

import { readFileSync } from 'node:fs';
import { secret } from '../api/config.ts';
import { callProc, closeDb, configureDb, type DbConfig } from '../db/callProc.ts';
import { bggThreadFetcher, collectRound, type CollectDeps } from './collector.ts';
import { runService } from './service.ts';
import { NEW_VOTE_SCAN, PERL_VOTE_SCAN, runVoteScan } from './votes.ts';

const USAGE = `usage: jobs <command> [<game>] [options]
  run
  collect <game>
  scan-votes <game> [--perl] [--up-to <article>]
  reset-votes <game>
  rescan <game>`;

export function jobsDbConfig(env: NodeJS.ProcessEnv = process.env): DbConfig {
  let password = env.CASSY_DB_PASSWORD_JOBS;
  if (env.CASSY_DB_PASSWORD_JOBS_FILE) {
    try {
      password = readFileSync(env.CASSY_DB_PASSWORD_JOBS_FILE, 'utf8').replace(/\r?\n$/, '');
    } catch {
      throw new Error("CASSY_DB_PASSWORD_JOBS_FILE names a file that can't be read");
    }
  }
  if (!password) throw new Error('CASSY_DB_PASSWORD_JOBS (or CASSY_DB_PASSWORD_JOBS_FILE) is missing or empty');
  const db: DbConfig = { database: env.CASSY_DB_NAME || 'werewolf', passwords: { jobs: password }, connectionLimit: 2 };
  if (env.CASSY_DB_SOCKET) db.socketPath = env.CASSY_DB_SOCKET;
  else {
    db.host = env.CASSY_DB_HOST || '127.0.0.1';
    db.port = Number(env.CASSY_DB_PORT || 3306);
  }
  return db;
}

function gameId(arg: string | undefined): number {
  if (!arg || !/^[1-9]\d*$/.test(arg)) throw new UsageError('<game> must be a game id');
  return Number(arg);
}

class UsageError extends Error {}

/** The collector's real helpers: BGG with the token, the new vote scan, logs to stdout. */
export function collectDeps(env: NodeJS.ProcessEnv = process.env): CollectDeps {
  const problems: string[] = [];
  const token = secret(env, 'BGG_API_TOKEN', problems)?.trim();
  if (problems.length > 0) throw new Error(problems.join('\n'));
  if (!token) throw new Error('BGG_API_TOKEN (or BGG_API_TOKEN_FILE) is missing or empty');
  return {
    fetchThread: bggThreadFetcher(token),
    scanVotes: (gameId) => runVoteScan(gameId, { options: NEW_VOTE_SCAN }),
    log: (line) => console.log(line),
  };
}

export async function main(argv: string[]): Promise<number> {
  const [command, game, ...rest] = argv;
  try {
    if (command === 'run') {
      if (game !== undefined) throw new UsageError(`unknown option ${game}`);
      const deps = collectDeps();
      configureDb(jobsDbConfig());
      const stop = new AbortController();
      const onSignal = () => stop.abort();
      process.once('SIGTERM', onSignal);
      process.once('SIGINT', onSignal);
      await runService({ deps, signal: stop.signal, heartbeatUrl: process.env.CASSY_HEARTBEAT_URL || null });
    } else if (command === 'collect') {
      const id = gameId(game);
      if (rest.length > 0) throw new UsageError(`unknown option ${rest[0]}`);
      const deps = collectDeps();
      configureDb(jobsDbConfig());
      const round = await collectRound(deps, id);
      if (round.games.length === 0) console.log(JSON.stringify({ gameId: id, collected: false, why: 'no such game, or it has no thread id' }));
    } else if (command === 'scan-votes') {
      const id = gameId(game);
      let perl = false;
      let upTo: number | undefined;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--perl') perl = true;
        else if (rest[i] === '--up-to' && /^\d+$/.test(rest[i + 1] ?? '')) upTo = Number(rest[++i]);
        else throw new UsageError(`unknown option ${rest[i]}`);
      }
      configureDb(jobsDbConfig());
      const r = await runVoteScan(id, { options: perl ? PERL_VOTE_SCAN : NEW_VOTE_SCAN, upTo });
      console.log(JSON.stringify(r));
    } else if (command === 'reset-votes' || command === 'rescan') {
      const id = gameId(game);
      if (rest.length > 0) throw new UsageError(`unknown option ${rest[0]}`);
      configureDb(jobsDbConfig());
      const [row] = await callProc('jobs', command === 'rescan' ? 'collector_rescan' : 'collector_reset_game', [id]);
      console.log(JSON.stringify({ gameId: id, ...row }));
    } else {
      throw new UsageError(command ? `unknown command ${command}` : 'no command');
    }
    return 0;
  } catch (err) {
    if (err instanceof UsageError) {
      console.error(`${err.message}\n${USAGE}`);
      return 2;
    }
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  } finally {
    await closeDb();
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
