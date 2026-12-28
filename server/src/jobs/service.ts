// The jobs service's loop (the `jobs` service, exactly one copy; replaces the
// `scripts` loop in docker-compose.prod.yml and bin/run_collect_posts.sh).
//
// Every round: the round tasks marked 'start' (physics processing when
// CASSY_PHYSICS=on, src/jobs/physics.ts, so a slow BGG fetch never delays it), the collector
// (src/jobs/collector.ts), the other round tasks (automod), the Better Stack
// heartbeat, then, once an hour, the Fun Statistics (procedure
// stats_refresh). Then a 60 s pause, as the old loop had; rounds never
// overlap. Each task runs in its own try/catch: one that fails is logged and
// the round goes on.
// After the start tasks, and again after the collector and the other tasks,
// it rings the live doorbell (Valkey, src/live/doorbell.ts ValkeyRinger), so
// the API copies send the new events (votes, tallies, physics) at once
// instead of at their next 2-second poll.
// Beside it, the daily jobs have their own loop (src/jobs/daily.ts: the
// stale-game job, the avatar refresh, the live-event trim, once a day at a
// fixed UTC time), so a long avatar pass never delays the collector.
// And its own loop sends the BGG outbox every 15 s (src/jobs/outbox.ts),
// so a password GeekMail or a player-list edit doesn't wait for a collector
// round; the two share one BGG writer, which sends one write at a time.
// And the Web Push sender has its own loop every 15 s (src/jobs/push.ts):
// chat notifications, deadline reminders and tests.
// On TERM or INT it finishes the round in progress, skips the pause and
// returns (the old loop's trap). The heartbeat is sent only after a round
// that reached the database: a silent heartbeat tells Better Stack the jobs
// are stuck or the database is down.

import { callProc } from '../db/callProc.ts';
import { collectRound, type CollectDeps } from './collector.ts';
import { DAILY_CHECK_MS, dailyRound, type DailyDeps, type DailyTask } from './daily.ts';

/** A job that runs once in every round. */
export interface RoundTask {
  /** The task's name, used in its log lines (`[name] round failed`). */
  name: string;
  /** 'start': before the collector; 'end' (the default): after it. */
  at?: 'start' | 'end';
  /** Does the work; a rejection is logged and the round goes on. */
  run: () => Promise<unknown>;
}

/** The jobs service's settings: the collector's helpers, the side loops and test hooks. */
export interface ServiceOptions {
  /** The collector's helpers (BGG fetch, vote scan, tally poster, log). */
  deps: CollectDeps;
  /** The pause after each round. */
  roundMs?: number;
  /** Better Stack's heartbeat URL (CASSY_HEARTBEAT_URL); none: no heartbeat. */
  heartbeatUrl?: string | null;
  /** How often the Fun Statistics are worked out; 0: never. */
  statsEveryMs?: number;
  /** Ends the loop after the round in progress. */
  signal: AbortSignal;
  /** For tests: replaces the heartbeat's fetch. */
  fetch?: typeof fetch;
  /** For tests: replaces stats_refresh; resolves to the number of stats worked out. */
  refreshStats?: () => Promise<number>;
  /** One BGG outbox round (src/jobs/outbox.ts outboxSender); none: no outbox loop. */
  outbox?: () => Promise<unknown>;
  /** The pause after each outbox round. */
  outboxMs?: number;
  /** One Web Push sender round (src/jobs/push.ts pushRound); none: push is off. */
  push?: () => Promise<unknown>;
  /** The pause after each push round. */
  pushMs?: number;
  /** The round's other jobs, in order within their place. */
  tasks?: RoundTask[];
  /** Rings the live doorbell; none: the API's poll alone. Never throws. */
  ring?: () => Promise<void>;
  /** The daily jobs; none: no daily loop. */
  daily?: DailyTask[];
  /** The daily loop's settings (the time, and fakes for tests). */
  dailyDeps?: Omit<DailyDeps, 'log'>;
  /** How often the daily loop checks for a run due. */
  dailyCheckMs?: number;
}

/** The pause after each collector round, in milliseconds (the old loop's 60 s). */
export const ROUND_MS = 60_000;
/** How often the Fun Statistics are worked out, in milliseconds (hourly). */
export const STATS_EVERY_MS = 3_600_000;
/** The pause after each BGG outbox round, in milliseconds. */
export const OUTBOX_EVERY_MS = 15_000;
/** The pause after each Web Push sender round, in milliseconds. */
export const PUSH_EVERY_MS = 15_000;

/**
 * Work out the Fun Statistics (stats_refresh).
 *
 * @returns the number of stats worked out
 */
async function refreshStats(): Promise<number> {
  return (await callProc('jobs', 'stats_refresh')).length;
}

/**
 * Wait, but stop waiting as soon as `signal` aborts.
 *
 * @param ms - how long to wait, in milliseconds
 * @param signal - ends the wait early
 * @returns a promise that resolves after the wait (never rejects)
 */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * A side loop (the BGG outbox, the push sender): a round, a pause, until
 * `signal` aborts. A failed round is logged; the next one tries again.
 *
 * @param round - one round
 * @param everyMs - the pause after each round
 * @param signal - ends the loop
 * @param log - where a failure is logged
 * @param failed - the log line's start for a failed round ('[bgg] outbox round failed')
 */
async function runLoop(
  round: () => Promise<unknown>,
  everyMs: number,
  signal: AbortSignal,
  log: (line: string) => void,
  failed: string,
): Promise<void> {
  while (!signal.aborted) {
    try {
      await round();
    } catch (err) {
      log(`${failed}: ${message(err)}`);
    }
    if (signal.aborted) break;
    await pause(everyMs, signal);
  }
}

/**
 * Run round tasks in order, each in its own try/catch.
 *
 * @param tasks - the tasks to run
 * @param log - where a failure is logged
 */
async function runTasks(tasks: RoundTask[], log: (line: string) => void): Promise<void> {
  for (const task of tasks) {
    try {
      await task.run();
    } catch (err) {
      log(`[${task.name}] round failed: ${message(err)}`);
    }
  }
}

/**
 * The daily loop: a check, a pause, until `signal` aborts. The doorbell rings after a check that ran something.
 *
 * @param tasks - the daily jobs
 * @param deps - the daily check's settings and log
 * @param everyMs - the pause between checks
 * @param signal - ends the loop
 * @param ring - rings the live doorbell
 */
async function runDaily(
  tasks: DailyTask[],
  deps: DailyDeps,
  everyMs: number,
  signal: AbortSignal,
  ring: () => Promise<void>,
): Promise<void> {
  while (!signal.aborted) {
    try {
      if ((await dailyRound(tasks, deps)).length > 0) await ring();
    } catch (err) {
      deps.log(`[daily] check failed: ${message(err)}`);
    }
    if (signal.aborted) break;
    await pause(everyMs, signal);
  }
}

/**
 * Run the jobs service: collector rounds, plus the outbox, push and daily loops beside them, until `signal` aborts.
 *
 * @param options - the collector's helpers, the loops to run and test hooks
 * @returns how many collector rounds ran
 * @remarks Waits for every side loop to finish before it resolves.
 */
export async function runService(options: ServiceOptions): Promise<number> {
  const { deps, signal } = options;
  const outboxLoop = options.outbox
    ? runLoop(options.outbox, options.outboxMs ?? OUTBOX_EVERY_MS, signal, deps.log, '[bgg] outbox round failed')
    : Promise.resolve();
  const pushLoop = options.push
    ? runLoop(options.push, options.pushMs ?? PUSH_EVERY_MS, signal, deps.log, '[push] round failed')
    : Promise.resolve();
  const roundMs = options.roundMs ?? ROUND_MS;
  const statsEveryMs = options.statsEveryMs ?? STATS_EVERY_MS;
  const doFetch = options.fetch ?? fetch;
  const startTasks = (options.tasks ?? []).filter((t) => t.at === 'start');
  const endTasks = (options.tasks ?? []).filter((t) => t.at !== 'start');
  const ring = options.ring ?? (async () => {});
  const dailyLoop = options.daily?.length
    ? runDaily(options.daily, { ...options.dailyDeps, log: deps.log }, options.dailyCheckMs ?? DAILY_CHECK_MS, signal, ring)
    : Promise.resolve();
  let statsAt = -Infinity;
  let rounds = 0;
  deps.log('[jobs] started');
  while (!signal.aborted) {
    rounds++;
    if (startTasks.length > 0) {
      await runTasks(startTasks, deps.log);
      await ring();
    }
    let reachedDb = false;
    try {
      await collectRound(deps);
      reachedDb = true;
    } catch (err) {
      deps.log(`[collect] round failed: ${message(err)}`);
    }
    await runTasks(endTasks, deps.log);
    await ring();
    if (reachedDb && options.heartbeatUrl) {
      try {
        const res = await doFetch(options.heartbeatUrl, { signal: AbortSignal.timeout(10_000) });
        await res.body?.cancel();
      } catch {
        // A slow or failed ping never holds up the loop.
      }
    }
    if (statsEveryMs > 0 && Date.now() - statsAt >= statsEveryMs) {
      statsAt = Date.now();
      try {
        const count = await (options.refreshStats ?? refreshStats)();
        deps.log(`[stats] ${count} Fun Statistics worked out in ${((Date.now() - statsAt) / 1000).toFixed(1)} s`);
      } catch (err) {
        deps.log(`[stats] failed: ${message(err)}`);
      }
    }
    if (signal.aborted) break;
    await pause(roundMs, signal);
  }
  await outboxLoop;
  await dailyLoop;
  await pushLoop;
  deps.log(`[jobs] stopped cleanly after ${rounds} rounds`);
  return rounds;
}
