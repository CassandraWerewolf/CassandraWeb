// The day kill, once the votes are counted after dusk (old 'lynch' state of
// bin/automod.pl). The tally's first line with votes standing is killed:
//   - a Tough seat loses a life instead;
//   - witches whose order tonight targets the seat are locked;
//   - "[Killed Name]", the reveal, and a Brutal seat's Brutal Kill;
//   - the dead seats' roles pass on (promotion);
//   - priests of type "daykill" or "all" get a view of each dead seat at dawn;
//   - each living Random Role Seer gets a view of a random player whose vote
//     for it still stands.
// No votes, a vote that isn't for a player (No Kill), or a player who holds
// no living seat: "[b]No Day Kill[/b]".
//
// Fixed old bugs: no hard-coded user ids for the No Kill and nightfall
// voters (17: the tally line has no player); roles as played now (7); seats,
// not people (16).

import type { DayTally } from '../../votes/tally.ts';
import { ORDERS_LOCKED, witchesToLock } from './blocks.ts';
import { Deaths, type DeathsOutcome } from './deaths.ts';
import { pick, seatRole, type Random, type RuleOrder, type RuleSeat, type RuleTemplate } from './model.ts';

/** The result post when no one is killed by the day kill. */
export const NO_DAY_KILL = '[b]No Day Kill[/b]\n';

/**
 * The seat the day kill falls on: the tally's first line with votes, when it
 * is a player holding a living seat.
 *
 * @param seats - the game's seats
 * @param tally - the day's final tally
 * @returns the seat, or null for no day kill
 */
export function dayKillSeat(seats: readonly RuleSeat[], tally: DayTally): RuleSeat | null {
  const line = tally.byVotee.find((l) => l.count > 0);
  if (!line || line.id === null) return null;
  return seats.find((s) => s.alive && s.userId === line.id) ?? null;
}

/**
 * The day kill (see the top of this file).
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the day that ended
 * @param tally - the day's final tally
 * @param random - random numbers in [0, 1) (promotions, Random Role Seers)
 * @returns the deaths, the result post, and the notices, locks and orders they bring
 */
export function dayKill(
  template: RuleTemplate,
  seats: readonly RuleSeat[],
  orders: readonly RuleOrder[],
  day: number,
  tally: DayTally,
  random: Random,
): DeathsOutcome {
  const d = new Deaths(template, seats, orders, day);
  const victim = dayKillSeat(seats, tally);
  if (victim === null) {
    d.out.post = NO_DAY_KILL;
  } else {
    d.strike(victim.id);
    // The victim (Tough or not) and every Brutal Kill victim lock the witches aiming at them.
    for (const target of [victim.id, ...d.out.killed.filter((k) => k !== victim.id)]) {
      for (const w of witchesToLock(template, seats, orders, day, target)) {
        if (d.out.locks.includes(w)) continue;
        d.out.locks.push(w);
        d.out.notices.push({ seatId: w, text: ORDERS_LOCKED });
      }
    }
    if (d.out.killed.length === 0) d.out.post = NO_DAY_KILL;
  }
  d.promote(random);
  const living = d.living();
  if (template.priest === 'daykill' || template.priest === 'all') {
    for (const p of living.filter((s) => seatRole(s, template)?.key === 'priest')) {
      for (const k of d.out.killed) d.out.orders.push({ seatId: p.id, action: 'Day Kill View', targetSeat: k, day });
    }
  }
  const voters = (userId: number): number[] => {
    const line = tally.byVotee.find((l) => l.id === userId);
    const ids = new Set((line?.votes ?? []).filter((v) => !v.unvoted && v.id !== null).map((v) => v.id!));
    return seats.filter((s) => ids.has(s.userId)).map((s) => s.id);
  };
  for (const rrs of living.filter((s) => seatRole(s, template)?.key === 'random_role_seer')) {
    const target = pick(voters(rrs.userId), random);
    if (target !== undefined) d.out.orders.push({ seatId: rrs.id, action: 'View', targetSeat: target, day });
  }
  return d.out;
}
