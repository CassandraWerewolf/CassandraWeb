// The jobs service's daily jobs (phase 6; replaces the scripts loop's
// stamp-file checks in docker-compose.prod.yml and the --apply runs of
// bin/stale_games.php and bin/avatars.php): the stale-game job
// (src/jobs/staleGames.ts), the avatar refresh (src/jobs/avatars.ts) and the
// live-event trim (procedure live_events_trim).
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

export const DAILY_AT_UTC = '10:00';
export const DAILY_CHECK_MS = 60_000;

export interface DailyTask {
  /** Job_runs.name: 'stale_games', 'avatars', 'live_events_trim'. */
  name: string;
  /** Does the job; resolves to a line of counts for the log and Job_runs.result. */
  run: () => Promise<string>;
}

export interface DailyDeps {
  log: (line: string) => void;
  /** 'HH:MM', UTC. */
  at?: string;
  now?: () => Temporal.Instant;
  /** For tests: job_daily_claim and job_daily_done. */
  claim?: (name: string, day: string) => Promise<boolean>;
  done?: (name: string, result: string) => Promise<void>;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** A daily time setting ('HH:MM', UTC), or null when it isn't one. */
export function dailyTime(value: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

/** The day whose run is due at `now` (UTC 'YYYY-MM-DD'): today once its time has come, else yesterday. */
export function dueDay(now: Temporal.Instant, at: string = DAILY_AT_UTC): string {
  const time = dailyTime(at) ?? dailyTime(DAILY_AT_UTC)!;
  const utc = now.toZonedDateTimeISO('UTC');
  const today = utc.toPlainDate();
  const slot = today.toPlainDateTime({ hour: time.hour, minute: time.minute }).toZonedDateTime('UTC');
  return (Temporal.ZonedDateTime.compare(utc, slot) >= 0 ? today : today.subtract({ days: 1 })).toString();
}

async function claimRun(name: string, day: string): Promise<boolean> {
  const [row] = await callProc<{ claimed: number }>('jobs', 'job_daily_claim', [name, day]);
  return Number(row?.claimed) === 1;
}

async function recordDone(name: string, result: string): Promise<void> {
  await callProc('jobs', 'job_daily_done', [name, result]);
}

/** One check: every daily job not yet run for the day due runs now, in order. Returns the names that ran. */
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

/** The live-event trim: the outbox's rows older than a day. */
export async function trimLiveEvents(): Promise<string> {
  const [row] = await callProc<{ deleted: number }>('jobs', 'live_events_trim');
  return `${Number(row?.deleted ?? 0)} live events deleted`;
}
