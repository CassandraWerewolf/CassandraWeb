// The jobs service's daily jobs (phase 6; replaces the scripts loop's
// stamp-file checks in docker-compose.prod.yml and the --apply runs of
// bin/stale_games.php and bin/avatars.php): the stale-game job
// (src/jobs/staleGames.ts), the avatar refresh (src/jobs/avatars.ts), the
// deleted-accounts job (src/jobs/deletedAccounts.ts), the live-event trim (procedure live_events_trim) and the Fun Statistics
// (procedure stats_refresh).
//
// Each runs once a day at a fixed UTC time (CASSY_DAILY_AT_UTC, default
// 10:00, 4 or 5 in the morning on the game clock). The day it last ran is
// kept in the database (Job_runs, job_daily_claim), so a restart, a second
// copy or a slow round never runs one twice in a day; a day missed while the
// service was down is run once when it comes back. Each job runs in its own
// try/catch: one that fails is logged and recorded (job_daily_done), and the
// others still run. A failed job waits for the next day, as the old scripts
// did once they had reached the database; a claim that can't reach the
// database is tried again at the next check.

import { callProc } from '../db/callProc.ts';

/** The default time of day the daily jobs run, HH:MM in UTC (4 or 5 in the morning on the game clock). */
export const DAILY_AT_UTC = '10:00';
/** How often the service checks whether a daily job is due, in milliseconds. */
export const DAILY_CHECK_MS = 60_000;

/** One daily job: its Job_runs name and the work. */
export interface DailyTask {
  /** Job_runs.name: 'stale_games', 'avatars', 'deleted_accounts', 'live_events_trim', 'web_assets', 'stats'. */
  name: string;
  /** Does the job; resolves to a line of counts for the log and Job_runs.result. */
  run: () => Promise<string>;
}

/** What a daily check needs: a log, the time of day, and test hooks. */
export interface DailyDeps {
  /** Where each job's result line goes. */
  log: (line: string) => void;
  /** 'HH:MM', UTC; defaults to {@link DAILY_AT_UTC}. */
  at?: string;
  /** For tests: the current time. */
  now?: () => Temporal.Instant;
  /** For tests: replaces job_daily_claim (true when this run won the day). */
  claim?: (name: string, day: string) => Promise<boolean>;
  /** For tests: replaces job_daily_done. */
  done?: (name: string, result: string) => Promise<void>;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * A daily time setting ('HH:MM', UTC), or null when it isn't one.
 *
 * @param value - the setting as written
 * @returns the hour and minute, or null
 */
export function dailyTime(value: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

/**
 * The day whose run is due at `now` (UTC 'YYYY-MM-DD'): today once its time has come, else yesterday.
 *
 * @param now - the current instant
 * @param at - the daily time, 'HH:MM' UTC (an invalid value falls back to {@link DAILY_AT_UTC})
 * @returns the due day as 'YYYY-MM-DD'
 */
export function dueDay(now: Temporal.Instant, at: string = DAILY_AT_UTC): string {
  const time = dailyTime(at) ?? dailyTime(DAILY_AT_UTC)!;
  const utc = now.toZonedDateTimeISO('UTC');
  const today = utc.toPlainDate();
  const slot = today.toPlainDateTime({ hour: time.hour, minute: time.minute }).toZonedDateTime('UTC');
  return (Temporal.ZonedDateTime.compare(utc, slot) >= 0 ? today : today.subtract({ days: 1 })).toString();
}

/**
 * Claim a job's run for a day (job_daily_claim).
 *
 * @param name - the job's Job_runs name
 * @param day - the due day, 'YYYY-MM-DD'
 * @returns true when this call claimed it; false when it has run (or is running) for that day
 */
async function claimRun(name: string, day: string): Promise<boolean> {
  const [row] = await callProc<{ claimed: number }>('jobs', 'job_daily_claim', [name, day]);
  return Number(row?.claimed) === 1;
}

/**
 * Record a job's result (job_daily_done).
 *
 * @param name - the job's Job_runs name
 * @param result - the counts line, or `failed: <message>`
 */
async function recordDone(name: string, result: string): Promise<void> {
  await callProc('jobs', 'job_daily_done', [name, result]);
}

/**
 * One check: every daily job not yet run for the day due runs now, in order.
 *
 * @param tasks - the daily jobs, in order
 * @param deps - the log, the time of day and test hooks
 * @returns the names of the jobs that ran (failed ones included)
 * @remarks Never throws: a failed claim waits for the next check, a failed job is logged and recorded.
 */
export async function dailyRound(tasks: readonly DailyTask[], deps: DailyDeps): Promise<string[]> {
  const day = dueDay((deps.now ?? Temporal.Now.instant)(), deps.at);
  const claim = deps.claim ?? claimRun;
  const done = deps.done ?? recordDone;
  const ran: string[] = [];
  for (const task of tasks) {
    let claimed: boolean;
    try {
      claimed = await claim(task.name, day);
    } catch (err) {
      deps.log(`[daily] ${task.name}: couldn't claim the run for ${day} (tried again at the next check): ${message(err)}`);
      continue;
    }
    if (!claimed) continue;
    ran.push(task.name);
    const started = Date.now();
    let result: string;
    try {
      result = await task.run();
      deps.log(`[daily] ${task.name} (${day}): ${result} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    } catch (err) {
      result = `failed: ${message(err)}`;
      deps.log(`[daily] ${task.name} (${day}) ${result}`);
    }
    try {
      await done(task.name, result);
    } catch (err) {
      deps.log(`[daily] ${task.name}: couldn't record the result: ${message(err)}`);
    }
  }
  return ran;
}

/**
 * The live-event trim: deletes Live_events rows older than a day (live_events_trim).
 *
 * @returns the counts line for the log and Job_runs
 */
export async function trimLiveEvents(): Promise<string> {
  const [row] = await callProc<{ deleted: number }>('jobs', 'live_events_trim');
  return `${Number(row?.deleted ?? 0)} live events deleted`;
}

/**
 * The Fun Statistics: works out every stat and stores its rows (stats_refresh).
 *
 * @returns the counts line for the log and Job_runs
 * @remarks Daily, not hourly: about 24 s of database work on production, and the
 *   stats pages don't need fresher numbers. A restart doesn't run it again the same
 *   day (Job_runs).
 */
export async function refreshStats(): Promise<string> {
  const rows = await callProc('jobs', 'stats_refresh');
  return `${rows.length} Fun Statistics worked out`;
}
