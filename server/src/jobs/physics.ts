// Physics processing (phase 6; was bin/process_physics.sh and
// werewolf/process_physics.php, every 30 s): the first task of each jobs
// round (src/jobs/service.ts), before post collection, so a slow BGG fetch
// never holds it up. A run may be up to a round late (Todd, 2026-12-25).
//
// For each schedule of a game In Progress (physics_schedules: items before
// moves in each game), when its latest time slot is after its last run, it
// claims that slot and carries out the game's active orders of that kind
// (physics_run: one transaction per game and kind). A slot is claimed once
// even if two copies ran. 'immediate' schedules are carried out in the API
// request that gives the order.

import { z } from 'zod';
import { callProc } from '../db/callProc.ts';
import { dueSlot, gameClock, type Frequency } from '../physics/schedule.ts';

const ScheduleRow = z.object({
  game_id: z.coerce.number(),
  type: z.enum(['item', 'movement']),
  frequency: z.enum(['7daily', '5daily', 'hourly', '2hourly', '30mins', '15mins', 'immediate']),
  minute: z.coerce.number(),
  hour: z.coerce.number().nullable(),
  last_run: z.string().nullable(),
});

const RunRow = z.object({ claimed: z.coerce.number(), done: z.coerce.number(), refused: z.coerce.number() });

/** One schedule's run: the game, the kind of orders, the slot (US Central wall time) and what was done. */
export interface PhysicsRun {
  gameId: number;
  type: 'item' | 'movement';
  slot: string;
  /** This copy claimed the slot (false: another got it first). */
  claimed: boolean;
  done: number;
  refused: number;
}

/** One physics round's runs. */
export interface PhysicsRoundResult {
  runs: PhysicsRun[];
  /** Orders carried out or refused: something changed, so the doorbell should ring. */
  changed: number;
}

/** One physics round: every due schedule (or one game's), in order. A failed run is logged; the others go on. */
export async function physicsRound(
  log: (line: string) => void,
  options: { now?: Temporal.Instant; gameId?: number } = {},
): Promise<PhysicsRoundResult> {
  const clock = gameClock(options.now ?? Temporal.Now.instant());
  const rows = z
    .array(ScheduleRow)
    .parse(await callProc('jobs', 'physics_schedules'))
    .filter((r) => options.gameId === undefined || r.game_id === options.gameId);
  const runs: PhysicsRun[] = [];
  let changed = 0;
  for (const row of rows) {
    const slot = dueSlot({ frequency: row.frequency as Frequency, minute: row.minute, hour: row.hour }, row.last_run, clock);
    if (!slot) continue;
    try {
      const [result] = await callProc('jobs', 'physics_run', [row.game_id, row.type, slot, row.last_run]);
      const r = RunRow.parse(result);
      const run = { gameId: row.game_id, type: row.type, slot, claimed: r.claimed === 1, done: r.done, refused: r.refused };
      runs.push(run);
      changed += r.done + r.refused;
      if (run.claimed) log(`[physics] game ${run.gameId} ${run.type} ${slot}: ${r.done} done, ${r.refused} refused`);
    } catch (err) {
      log(`[physics] game ${row.game_id} ${row.type} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { runs, changed };
}
