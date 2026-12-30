// The jobs CLI (phase 6): the jobs service itself, and one-off jobs an admin
// runs by hand.
//
//   npm run jobs -- run
//       the jobs service: physics processing and a collector round, then a
//       60 s pause, until TERM or INT (src/jobs/service.ts); Fun Statistics
//       once an hour; the BGG outbox every 15 s
//   npm run jobs -- stale-games [--apply]
//       the stale-game job now (src/jobs/staleGames.ts): without --apply a dry
//       run that lists what it would do and the GeekMails it would queue
//   npm run jobs -- avatars [--apply]
//       the avatar job now (src/jobs/avatars.ts): without --apply it counts the
//       players and the files it would delete, and asks BGG nothing
//   npm run jobs -- deleted-accounts [--apply]
//       the deleted-accounts job now (src/jobs/deletedAccounts.ts): without
//       --apply it lists the games it would cancel, the seats it would remove
//       and the games it would report, and asks BGG nothing
//   npm run jobs -- trim-live
//       delete live events older than a day now
//   (run does all three once a day by itself: src/jobs/daily.ts, and the shared
//   web_assets sweep when CASSY_WEB_ASSETS_DIR is set)
//   npm run jobs -- physics [<game>]
//       carry out the physics orders whose time has come now (one physics
//       round, src/jobs/physics.ts; <game>: that game's only); only with
//       CASSY_PHYSICS=on
//   npm run jobs -- automod [<game>]
//       one automod round now: each automod game (or that one) takes the
//       step that is due (src/jobs/automod.ts)
//   npm run jobs -- collect <game>
//       fetch the game's thread from BGG now, due or not, save its new posts,
//       scan them for votes and post a changed tally (one collector round for
//       that game)
//   npm run jobs -- outbox
//       send what waits in the BGG outbox now (one outbox round)
//   npm run jobs -- push
//       one Web Push sender round now (src/jobs/push.ts): tests asked for,
//       chat notifications due, deadline reminders due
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
//   CASSY_BGG_USER_AGENT          the User-Agent BGG's Cloudflare rule lets through, or
//                                 CASSY_BGG_USER_AGENT_FILE; kept out of the repo (every command)
//   BGG_API_TOKEN                 BGG's XML API token, or BGG_API_TOKEN_FILE (run, collect)
//   CASSY_HEARTBEAT_URL           optional (run): Better Stack's heartbeat, pinged after each round,
//                                 or CASSY_HEARTBEAT_URL_FILE (prod: a Swarm secret)
//   CASSY_BGG_WRITE               on: post, edit and GeekMail on BGG as Cassandra (run, collect,
//                                 outbox); anything else: nothing is written to BGG
//   BGG_USERNAME, BGG_PASSWORD    Cassandra's BGG login (or BGG_PASSWORD_FILE), when writing is on
//   CASSY_BGG_WRITE_THREADS       optional: write only in these threads (comma-separated ids)
//   CASSY_BGG_MAIL_TO             optional: GeekMail only these BGG names (comma-separated)
//   CASSY_BGG_CREATE_THREADS      on: Cassandra may make new threads (automod's thread_create), in
//                                 the forum CASSY_BGG_FORUM_ID; anything else: never (keep it off
//                                 until the request is confirmed: src/bgg/write.ts)
//   CASSY_DAILY_AT_UTC            optional (run): when the daily jobs run, HH:MM UTC (10:00)
//   CASSY_AVATAR_DIR              the avatars folder (/var/lib/cassy-avatars) (run, avatars)
//   CASSY_WEB_ASSETS_DIR          optional (run): the shared web_assets folder; daily, files no
//                                 api copy has marked for 30 days are deleted (src/web/assets.ts)
//   CASSY_AUTOMOD                 on: the service runs automod's round after the collector (run);
//                                 anything else: it doesn't (the automod command still runs)
//   CASSY_PHYSICS                 on: the service carries out physics orders at the start of each
//                                 round (run), and the physics command works; anything else:
//                                 neither, and orders wait (Todd, 2026-12-26)
//   CASSY_VALKEY_URL              optional (run, physics): the live doorbell (redis://host:port),
//                                 rung after each round's work; missing: the API's 2 s poll alone
//   CASSY_VALKEY_USER             its ACL user (jobs)
//   CASSY_VALKEY_PASSWORD         its password, or CASSY_VALKEY_PASSWORD_FILE
//   CASSY_VAPID_PUBLIC_KEY        optional (run, push): Web Push's VAPID public key (base64url,
//                                 the same as the API's)
//   CASSY_VAPID_PRIVATE_KEY       its private key, or CASSY_VAPID_PRIVATE_KEY_FILE; both missing: Web
//                                 Push is off (one warning). Make a pair once with
//                                 `npx web-push generate-vapid-keys`; a new pair ends every
//                                 subscription, so keep it with the stack's secrets
// Passwords, keys and the token are never printed. Output: counts and ids only.

import { readFileSync } from 'node:fs';
import { bggUserAgentSetting, secret, type ValkeyConfig } from '../api/config.ts';
import { setBggUserAgent } from '../bgg/client.ts';
import { callProc, closeDb, configureDb, type DbConfig } from '../db/callProc.ts';
import { bggWriterFromEnv } from '../bgg/write.ts';
import { bggThreadFetcher, collectRound, type CollectDeps } from './collector.ts';
import { ValkeyRinger } from '../live/doorbell.ts';
import { DEFAULT_AVATAR_DIR } from '../avatars/names.ts';
import { avatarsDaily, avatarsRun } from './avatars.ts';
import { deletedAccountsDaily, deletedAccountsRun } from './deletedAccounts.ts';
import { DAILY_AT_UTC, dailyTime, refreshStats, trimLiveEvents, type DailyTask } from './daily.ts';
import { bggFirstArticleFinder } from '../bgg/thread.ts';
import { outboxSender, type OutboxDeps } from './outbox.ts';
import { staleGamesDaily, staleGamesRun } from './staleGames.ts';
import { automodRound } from './automod.ts';
import { physicsRound } from './physics.ts';
import { pushRound, VAPID_SUBJECT, webPushTransport, type VapidKeys } from './push.ts';
import { P256DH_BYTES, pushKey } from '../push/subscription.ts';
import { runService, type RoundTask } from './service.ts';
import { sweepSharedAssets } from '../web/assets.ts';
import { tallyPoster } from './tallyPost.ts';
import { NEW_VOTE_SCAN, PERL_VOTE_SCAN, runVoteScan } from './votes.ts';

const USAGE = `usage: jobs <command> [<game>] [options]
  run
  physics [<game>]
  stale-games [--apply]
  avatars [--apply]
  deleted-accounts [--apply]
  trim-live
  automod [<game>]
  collect <game>
  outbox
  push
  scan-votes <game> [--perl] [--up-to <article>]
  reset-votes <game>
  rescan <game>`;

/**
 * The jobs account's database settings from the environment.
 *
 * @param env - the environment (CASSY_DB_PASSWORD_JOBS or _FILE, CASSY_DB_NAME, CASSY_DB_SOCKET or CASSY_DB_HOST/PORT)
 * @returns the pool settings for the `jobs` account only
 * @throws when the password is missing or its file can't be read
 */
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

/**
 * The live doorbell's settings, or null when CASSY_VALKEY_URL is unset.
 *
 * @param env - the environment (CASSY_VALKEY_URL, CASSY_VALKEY_USER, CASSY_VALKEY_PASSWORD or _FILE)
 * @returns the Valkey settings, or null to run without the doorbell
 * @throws when the URL is malformed or the password is missing
 */
export function jobsValkeyConfig(env: NodeJS.ProcessEnv = process.env): ValkeyConfig | null {
  if (!env.CASSY_VALKEY_URL) return null;
  if (!/^rediss?:\/\/[^/\s]+/.test(env.CASSY_VALKEY_URL)) throw new Error('CASSY_VALKEY_URL must look like redis://host:port');
  const problems: string[] = [];
  const password = secret(env, 'CASSY_VALKEY_PASSWORD', problems);
  if (problems.length > 0) throw new Error(problems.join('\n'));
  if (!password) throw new Error('CASSY_VALKEY_URL is set but CASSY_VALKEY_PASSWORD (or _FILE) is missing');
  return { url: env.CASSY_VALKEY_URL, user: env.CASSY_VALKEY_USER || 'jobs', password };
}

/**
 * Better Stack's heartbeat URL, pinged after each round: CASSY_HEARTBEAT_URL, or
 * CASSY_HEARTBEAT_URL_FILE (prod keeps it in a Swarm secret, since anyone holding the URL
 * could send "all is well" pings).
 *
 * @param env - the environment
 * @returns the URL, or null when neither is set (then no heartbeat is sent)
 * @throws when CASSY_HEARTBEAT_URL_FILE names a file that can't be read
 */
export function heartbeatUrlFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const problems: string[] = [];
  const url = secret(env, 'CASSY_HEARTBEAT_URL', problems)?.trim() || null;
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return url;
}

/**
 * Web Push's VAPID keys from the environment.
 *
 * @param env - the environment (CASSY_VAPID_PUBLIC_KEY, CASSY_VAPID_PRIVATE_KEY or _FILE)
 * @returns the keys and subject, or null (with why) when push is off
 * @throws when only one key is set, a key is malformed or a key file can't be read
 */
export function vapidFromEnv(env: NodeJS.ProcessEnv = process.env): { keys: VapidKeys | null; why: string } {
  const problems: string[] = [];
  const privateText = secret(env, 'CASSY_VAPID_PRIVATE_KEY', problems)?.trim() || null;
  if (problems.length > 0) throw new Error(problems.join('\n'));
  const publicText = env.CASSY_VAPID_PUBLIC_KEY?.trim() || null;
  if (!publicText && !privateText) {
    return { keys: null, why: 'CASSY_VAPID_PUBLIC_KEY and CASSY_VAPID_PRIVATE_KEY are not set: Web Push is off' };
  }
  if (!publicText || !privateText) throw new Error('Web Push needs both CASSY_VAPID_PUBLIC_KEY and CASSY_VAPID_PRIVATE_KEY (or _FILE)');
  const publicKey = pushKey(publicText, P256DH_BYTES);
  const privateKey = pushKey(privateText, 32);
  if (!publicKey) throw new Error('CASSY_VAPID_PUBLIC_KEY must be a VAPID public key (65 bytes, base64url)');
  if (!privateKey) throw new Error('CASSY_VAPID_PRIVATE_KEY must be a VAPID private key (32 bytes, base64url)');
  return { keys: { publicKey, privateKey, subject: VAPID_SUBJECT }, why: 'Web Push is on' };
}

/**
 * The tasks of each round besides the collector, by the switches that are on.
 *
 * @param env - the environment (CASSY_PHYSICS, CASSY_AUTOMOD)
 * @param logLine - where the tasks log
 * @returns physics processing (at the start) when CASSY_PHYSICS=on, then automod when CASSY_AUTOMOD=on
 */
export function roundTasks(env: NodeJS.ProcessEnv, logLine: (line: string) => void): RoundTask[] {
  return [
    ...(env.CASSY_PHYSICS === 'on' ? [{ name: 'physics', at: 'start' as const, run: () => physicsRound(logLine) }] : []),
    ...(env.CASSY_AUTOMOD === 'on' ? [{ name: 'automod', run: () => automodRound(logLine) }] : []),
  ];
}

/**
 * The daily jobs, in the order they run.
 *
 * @param env - the environment (CASSY_AVATAR_DIR, CASSY_WEB_ASSETS_DIR)
 * @param bggToken - BGG's API token, or null (the avatar refresh is then skipped)
 * @returns the stale-game, avatar, deleted-accounts (after the avatars job, which
 *   finds the deleted accounts) and live-event-trim tasks, the shared web_assets
 *   sweep when CASSY_WEB_ASSETS_DIR is set, then the Fun Statistics (last: the longest)
 */
export function dailyTasks(env: NodeJS.ProcessEnv, bggToken: string | null): DailyTask[] {
  const dir = env.CASSY_AVATAR_DIR || DEFAULT_AVATAR_DIR;
  const assets = env.CASSY_WEB_ASSETS_DIR?.trim() || null;
  return [
    { name: 'stale_games', run: () => staleGamesDaily(log) },
    { name: 'avatars', run: () => avatarsDaily({ dir, bggToken, log }) },
    { name: 'deleted_accounts', run: () => deletedAccountsDaily({ bggToken, log }) },
    { name: 'live_events_trim', run: trimLiveEvents },
    ...(assets ? [{ name: 'web_assets', run: async () => `${await sweepSharedAssets(assets)} old shared asset files deleted` }] : []),
    { name: 'stats', run: refreshStats },
  ];
}

/**
 * CASSY_DAILY_AT_UTC, checked.
 *
 * @param env - the environment
 * @returns the daily time as HH:MM (UTC), {@link DAILY_AT_UTC} when unset
 * @throws when the value is not a time of day
 */
export function dailyAt(env: NodeJS.ProcessEnv): string {
  const at = env.CASSY_DAILY_AT_UTC || DAILY_AT_UTC;
  if (!dailyTime(at)) throw new Error('CASSY_DAILY_AT_UTC must be a time of day, HH:MM (UTC)');
  return at;
}

/**
 * Read the one-off commands' only option.
 *
 * @param rest - the arguments after the command
 * @returns true when `--apply` was given
 * @throws {@link UsageError} for any other argument
 */
function applyFlag(rest: (string | undefined)[]): boolean {
  let apply = false;
  for (const arg of rest) {
    if (arg === undefined) continue;
    if (arg === '--apply') apply = true;
    else throw new UsageError(`unknown option ${arg}`);
  }
  return apply;
}

/**
 * A `<game>` argument, checked.
 *
 * @param arg - the argument as typed
 * @returns the game id
 * @throws {@link UsageError} when it isn't a positive whole number
 */
function gameId(arg: string | undefined): number {
  if (!arg || !/^[1-9]\d*$/.test(arg)) throw new UsageError('<game> must be a game id');
  return Number(arg);
}

/** A mistake in the command line: main prints it with the usage text and exits 2. */
class UsageError extends Error {}

const log = (line: string) => console.log(line);

/**
 * The BGG writer (null while writing is off) and the XML API token (null if unset).
 *
 * @param env - the environment (BGG_API_TOKEN and the writer's settings, each with an optional _FILE)
 * @returns the writer, why it is on or off, and the token
 * @throws when a secret file can't be read
 */
export function bggSetup(env: NodeJS.ProcessEnv = process.env): { writer: OutboxDeps['writer']; why: string; token: string | null } {
  const problems: string[] = [];
  const token = secret(env, 'BGG_API_TOKEN', problems)?.trim() || null;
  const { writer, why } = bggWriterFromEnv(env, (name) => secret(env, name, problems));
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return { writer, why, token };
}

/**
 * The collector's real helpers: BGG with the token, the new vote scan, the tally poster, logs to stdout.
 *
 * @param env - the environment (BGG_API_TOKEN or _FILE)
 * @param writer - the BGG writer for tally posts, or null while writing is off
 * @returns the collector's dependencies
 * @throws when the token is missing or its file can't be read
 */
export function collectDeps(env: NodeJS.ProcessEnv = process.env, writer: OutboxDeps['writer'] = null): CollectDeps {
  const problems: string[] = [];
  const token = secret(env, 'BGG_API_TOKEN', problems)?.trim();
  if (problems.length > 0) throw new Error(problems.join('\n'));
  if (!token) throw new Error('BGG_API_TOKEN (or BGG_API_TOKEN_FILE) is missing or empty');
  return {
    fetchThread: bggThreadFetcher(token),
    scanVotes: (gameId) => runVoteScan(gameId, { options: NEW_VOTE_SCAN }),
    postTally: tallyPoster(writer, log),
    log,
  };
}

/**
 * Run one jobs command (see the usage text at the top of this file).
 *
 * @param argv - the arguments after `npm run jobs --`
 * @returns the exit code: 0 done, 1 failed, 2 usage mistake
 */
export async function main(argv: string[]): Promise<number> {
  const [command, game, ...rest] = argv;
  let ringer: ValkeyRinger | null = null;
  const openRinger = () => {
    const valkey = jobsValkeyConfig();
    ringer = valkey ? new ValkeyRinger(valkey, log) : null;
    log(ringer ? '[live] the doorbell rings after each round' : '[live] CASSY_VALKEY_URL is not set: the API finds new events by its 2 s poll');
    return ringer;
  };
  try {
    const problems: string[] = [];
    const agent = bggUserAgentSetting(process.env, problems);
    if (!agent) throw new Error(problems.join('\n'));
    setBggUserAgent(agent);
    if (command === 'run') {
      if (game !== undefined) throw new UsageError(`unknown option ${game}`);
      const bgg = bggSetup();
      const deps = collectDeps(process.env, bgg.writer);
      configureDb(jobsDbConfig());
      const stop = new AbortController();
      const onSignal = () => {
        if (!stop.signal.aborted) log('[jobs] stopping: finishing the current round and any daily job still running');
        stop.abort();
      };
      process.once('SIGTERM', onSignal);
      process.once('SIGINT', onSignal);
      log(`[bgg] ${bgg.why}`);
      log(`[physics] ${process.env.CASSY_PHYSICS === 'on' ? 'on' : 'off (CASSY_PHYSICS is not on): physics orders wait'}`);
      log(`[automod] ${process.env.CASSY_AUTOMOD === 'on' ? 'on' : 'off (CASSY_AUTOMOD is not on)'}`);
      const outbox = outboxSender({ writer: bgg.writer, why: bgg.why, firstArticle: bggFirstArticleFinder(bgg.token), log });
      const bell = openRinger();
      const at = dailyAt(process.env);
      log(`[daily] the daily jobs run at ${at} UTC`);
      const vapid = vapidFromEnv();
      log(`[push] ${vapid.why}`);
      await runService({
        deps,
        signal: stop.signal,
        heartbeatUrl: heartbeatUrlFromEnv(),
        outbox,
        tasks: roundTasks(process.env, log),
        ...(bell ? { ring: () => bell.ring() } : {}),
        daily: dailyTasks(process.env, bgg.token),
        dailyDeps: { at },
        ...(vapid.keys ? { push: pushRound({ transport: webPushTransport(vapid.keys), log }) } : {}),
      });
    } else if (command === 'stale-games') {
      const apply = applyFlag([game, ...rest]);
      configureDb(jobsDbConfig());
      const r = await staleGamesRun(log, { apply });
      if (!apply) for (const m of r.mails) console.log(`\n----- To: ${m.to.name} -----\nSubject: ${m.subject}\n\n${m.body}`);
      console.log(JSON.stringify({ apply, filled: r.filled, forgotten: r.forgotten, canceled: r.canceled, warned: r.warned, mails: r.mails.length }));
    } else if (command === 'avatars') {
      const apply = applyFlag([game, ...rest]);
      const problems: string[] = [];
      const token = secret(process.env, 'BGG_API_TOKEN', problems)?.trim() || null;
      if (problems.length > 0) throw new Error(problems.join('\n'));
      configureDb(jobsDbConfig());
      const r = await avatarsRun({ dir: process.env.CASSY_AVATAR_DIR || DEFAULT_AVATAR_DIR, bggToken: token, log, apply });
      console.log(JSON.stringify({ apply, ...r }));
    } else if (command === 'deleted-accounts') {
      const apply = applyFlag([game, ...rest]);
      const problems: string[] = [];
      const token = secret(process.env, 'BGG_API_TOKEN', problems)?.trim() || null;
      if (problems.length > 0) throw new Error(problems.join('\n'));
      configureDb(jobsDbConfig());
      const r = await deletedAccountsRun({ bggToken: token, log, apply });
      if (r.mail) console.log(`\n----- To: ${r.mailed.map((m) => m.name).join(', ')} -----\nSubject: ${r.mail.subject}\n\n${r.mail.body}`);
      console.log(JSON.stringify({ apply, canceled: r.canceled, unseated: r.unseated, reported: r.reported, mailed: r.mailed.length, found: r.found, waiting: r.waiting }));
    } else if (command === 'trim-live') {
      if (game !== undefined) throw new UsageError(`unknown option ${game}`);
      configureDb(jobsDbConfig());
      console.log(await trimLiveEvents());
    } else if (command === 'push') {
      if (game !== undefined) throw new UsageError(`unknown option ${game}`);
      const vapid = vapidFromEnv();
      if (!vapid.keys) throw new Error(vapid.why);
      configureDb(jobsDbConfig());
      console.log(JSON.stringify(await pushRound({ transport: webPushTransport(vapid.keys), log })()));
    } else if (command === 'physics') {
      const only = game === undefined ? undefined : gameId(game);
      if (rest.length > 0) throw new UsageError(`unknown option ${rest[0]}`);
      if (process.env.CASSY_PHYSICS !== 'on') throw new Error('physics is off (CASSY_PHYSICS is not on): nothing was carried out');
      configureDb(jobsDbConfig());
      const bell = openRinger();
      const round = await physicsRound(log, only === undefined ? {} : { gameId: only });
      if (round.changed > 0) await bell?.ring();
      console.log(JSON.stringify({ runs: round.runs.length, changed: round.changed }));
    } else if (command === 'automod') {
      const only = game === undefined ? undefined : gameId(game);
      if (rest.length > 0) throw new UsageError(`unknown option ${rest[0]}`);
      configureDb(jobsDbConfig());
      const bell = openRinger();
      const round = await automodRound(log, only === undefined ? {} : { gameId: only });
      if (round.steps.length > 0) await bell?.ring();
      console.log(JSON.stringify({ steps: round.steps.length, stuck: round.stuck.length }));
    } else if (command === 'outbox') {
      if (game !== undefined) throw new UsageError(`unknown option ${game}`);
      const bgg = bggSetup();
      configureDb(jobsDbConfig());
      log(`[bgg] ${bgg.why}`);
      const round = await outboxSender({ writer: bgg.writer, why: bgg.why, firstArticle: bggFirstArticleFinder(bgg.token), log })();
      console.log(JSON.stringify(round));
    } else if (command === 'collect') {
      const id = gameId(game);
      if (rest.length > 0) throw new UsageError(`unknown option ${rest[0]}`);
      const bgg = bggSetup();
      const deps = collectDeps(process.env, bgg.writer);
      configureDb(jobsDbConfig());
      log(`[bgg] ${bgg.why}`);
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
    (ringer as ValkeyRinger | null)?.close();
    await closeDb();
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
