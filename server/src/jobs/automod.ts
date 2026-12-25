// Automod's round in the jobs service (docs/rebuild/automod-plan.md, section
// 2; was bin/automod.pl with its lock file): after the collector, each
// automod game takes at most one step. For each game: its snapshot
// (am_game_snapshot), the day's tally when the step may need it, the step
// (src/automod/engine.ts), then its changes saved in one call
// (am_step_apply). A game that moved on in between is refused
// (step_conflict) and looked at again next round; one that fails is logged
// and the others go on.

import { callProc } from '../db/callProc.ts';
import { step as engineStep, type Step } from '../automod/engine.ts';
import type { Random } from '../automod/rules/model.ts';
import { parseSnapshot, type GameSnapshot } from '../automod/snapshot.ts';
import { loadTallyGame, loadTallyRows, tieBreakOf } from '../votes/tallyData.ts';
import { dayTally, NEW_TALLY, type DayTally } from '../votes/tally.ts';

/** One step a game took in a round. */
export interface AutomodStepResult {
  gameId: number;
  /** The step's name (start, dawn, dusk, daykill, …). */
  step: string;
  /** How many changes am_step_apply saved. */
  changes: number;
}

/** What one automod round did. */
export interface AutomodRound {
  /** The steps taken, one per game at most. */
  steps: AutomodStepResult[];
  /** Games stopped on a post BGG refused for good, or whose result is unknown. */
  stuck: number[];
}

/**
 * The tally of the game's day, for the states that read it.
 *
 * @param snap - the game
 * @returns the day's tally in the day and after dusk; else, or with no vote counter, null
 */
async function tallyFor(snap: GameSnapshot): Promise<DayTally | null> {
  if (snap.state !== 'day' && snap.state !== 'dusk_wait') return null;
  const game = await loadTallyGame('jobs', snap.id);
  if (!game || game.auto_vt === 'No') return null;
  const rows = await loadTallyRows('jobs', snap.id, snap.day);
  const notVoting = game.day === snap.day ? game.not_voting : [];
  return dayTally(snap.day, rows, notVoting, tieBreakOf(game.auto_vt), NEW_TALLY);
}

/**
 * One game's step now, saved.
 *
 * @param gameId - the game (Games.id)
 * @param now - the time of this round
 * @param random - random numbers in [0, 1)
 * @returns the step and how many changes were saved; null when it has nothing
 *   to do; 'stuck' when it waits for a post that failed
 * @throws ProcRefusal step_conflict when the game moved on since its snapshot (tried again next round)
 */
export async function automodGame(gameId: number, now: Temporal.Instant, random: Random): Promise<{ step: Step; changes: number } | null | 'stuck'> {
  const [row] = await callProc('jobs', 'am_game_snapshot', [gameId]);
  if (!row) return null;
  const snap = parseSnapshot(row);
  if (snap.wait?.failed) return 'stuck';
  const step = engineStep({ snap, now, random, tally: await tallyFor(snap) });
  if (!step) return null;
  const [applied] = await callProc('jobs', 'am_step_apply', [snap.id, snap.state, snap.day, snap.wait?.id ?? null, JSON.stringify(step.changes)]);
  return { step, changes: Number((applied as { changes?: unknown } | undefined)?.changes ?? 0) };
}

let lastStuck = '';

/**
 * One automod round: every due game (or one), one step each. A game that
 * fails is logged and the others go on.
 *
 * @param log - where the round's lines go
 * @param options - now (the round's time; default the clock), gameId (only
 *   that game), random (default Math.random)
 * @returns the steps taken and the games stuck on a failed post
 */
export async function automodRound(
  log: (line: string) => void,
  options: { now?: Temporal.Instant; gameId?: number; random?: Random } = {},
): Promise<AutomodRound> {
  const now = options.now ?? Temporal.Now.instant();
  const random = options.random ?? Math.random;
  const due = (await callProc('jobs', 'am_games_due', [options.gameId ?? null])) as { id: number }[];
  const round: AutomodRound = { steps: [], stuck: [] };
  for (const { id } of due) {
    try {
      const result = await automodGame(Number(id), now, random);
      if (result === 'stuck') {
        round.stuck.push(Number(id));
      } else if (result) {
        round.steps.push({ gameId: Number(id), step: result.step.name, changes: result.changes });
        log(`[automod] game ${id}: ${result.step.name} (${result.changes} changes)`);
      }
    } catch (err) {
      log(`[automod] game ${id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  // Said when the list changes, not every round.
  const stuck = round.stuck.join(', ');
  if (stuck !== lastStuck) {
    if (stuck) log(`[automod] stopped on a BGG post that failed or whose result is unknown (an admin must look): games ${stuck}`);
    lastStuck = stuck;
  }
  return round;
}
