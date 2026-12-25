// The jobs service's loop (the `jobs` service, exactly one copy; replaces the
// `scripts` loop in docker-compose.prod.yml and bin/run_collect_posts.sh).
//
// Every round: the collector (src/jobs/collector.ts), then the Better Stack
// heartbeat, then, once an hour, the Fun Statistics (procedure
// stats_refresh). Then a 60 s pause, as the old loop had; rounds never
// overlap.
// Beside it, its own loop sends the BGG outbox every 15 s (src/jobs/outbox.ts),
// so a password GeekMail or a player-list edit doesn't wait for a collector
// round; the two share one BGG writer, which sends one write at a time.
// On TERM or INT it finishes the round in progress, skips the pause and
// returns (the old loop's trap). The heartbeat is sent only after a round
// that reached the database: a silent heartbeat tells Better Stack the jobs
// are stuck or the database is down.

import { callProc } from '../db/callProc.ts';
import { collectRound, type CollectDeps } from './collector.ts';

export interface ServiceOptions {
  deps: CollectDeps;
  /** The pause after each round. */
  roundMs?: number;
  /** Better Stack's heartbeat URL (CASSY_HEARTBEAT_URL); none: no heartbeat. */
  heartbeatUrl?: string | null;
  /** How often the Fun Statistics are worked out; 0: never. */
  statsEveryMs?: number;
  /** Ends the loop after the round in progress. */
  signal: AbortSignal;
  /** For tests. */
  fetch?: typeof fetch;
  refreshStats?: () => Promise<number>;
  /** One BGG outbox round (src/jobs/outbox.ts outboxSender); none: no outbox loop. */
  outbox?: () => Promise<unknown>;
  /** The pause after each outbox round. */
  outboxMs?: number;
}

export const ROUND_MS = 60_000;
export const STATS_EVERY_MS = 3_600_000;
export const OUTBOX_EVERY_MS = 15_000;

async function refreshStats(): Promise<number> {
  return (await callProc('jobs', 'stats_refresh')).length;
}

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

/** The outbox loop: a round, a pause, until `signal` aborts. A failed round is logged; the next one tries again. */
async function runOutbox(outbox: () => Promise<unknown>, everyMs: number, signal: AbortSignal, log: (line: string) => void): Promise<void> {
  while (!signal.aborted) {
    try {
      await outbox();
    } catch (err) {
      log(`[bgg] outbox round failed: ${message(err)}`);
    }
    if (signal.aborted) break;
    await pause(everyMs, signal);
  }
}

/** Runs rounds until `signal` aborts; returns how many collector rounds ran. */
export async function runService(options: ServiceOptions): Promise<number> {
  const { deps, signal } = options;
  const outboxLoop = options.outbox
    ? runOutbox(options.outbox, options.outboxMs ?? OUTBOX_EVERY_MS, signal, deps.log)
    : Promise.resolve();
  const roundMs = options.roundMs ?? ROUND_MS;
  const statsEveryMs = options.statsEveryMs ?? STATS_EVERY_MS;
  const doFetch = options.fetch ?? fetch;
  let statsAt = -Infinity;
  let rounds = 0;
  deps.log('[jobs] started');
  while (!signal.aborted) {
    rounds++;
    let reachedDb = false;
    try {
      await collectRound(deps);
      reachedDb = true;
    } catch (err) {
      deps.log(`[collect] round failed: ${message(err)}`);
    }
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
  deps.log(`[jobs] stopped cleanly after ${rounds} rounds`);
  return rounds;
}
