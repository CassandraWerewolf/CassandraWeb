// Promotion (old promote_player): when a seat dies, one living seat whose
// role promotes on the death of the dead seat's role takes that role over:
// its actions, its group and its chat room. Chosen at random when several
// could.
//
// Fixed old bugs: roles match exactly (5: the old LIKE '%3%' matched 13 and
// 23 too); only this game's seats (6); roles as played now, promoted ones
// too (7); the role handed on is the one the dead seat played, even if it
// was itself promoted (8). A seat dying in the same post isn't promoted.
// A promoted seat keeps its Brutal Kill (the old code wrote over it).

import { actionsFor, pick, seatRole, type Random, type RuleSeat, type RuleTemplate, type SeatActions } from './model.ts';

/** A seat taking over a dead seat's role. */
export interface Promotion {
  /** The promoted seat. */
  seatId: number;
  /** The template role it now plays (Seats.automod_promoted_id). */
  promotedId: number;
  /** Its game actions from now on. */
  actions: SeatActions;
  /** The line in its moderator chat. */
  notice: string;
  /** The group room it joins, with the notice posted there. */
  room: { group: string; text: string } | null;
}

/**
 * Who takes over the dead seat's role, if anyone. `seats` is the game now:
 * this step's dead are already marked dead.
 *
 * @param template - the game's template
 * @param dead - the seat that died
 * @param seats - the game's seats now
 * @param random - random numbers in [0, 1) (one of several who could take it)
 * @returns the promotion, or null when no one takes the role over
 */
export function promotionFor(template: RuleTemplate, dead: RuleSeat, seats: readonly RuleSeat[], random: Random): Promotion | null {
  const lost = seatRole(dead, template);
  if (!lost) return null;
  const candidates = seats.filter((s) => {
    if (!s.alive || s.id === dead.id) return false;
    const r = seatRole(s, template);
    return r !== null && r.key !== lost.key && r.role.promoteOnDeathOf.includes(lost.key);
  });
  const chosen = pick(candidates, random);
  if (!chosen) return null;
  return {
    seatId: chosen.id,
    promotedId: lost.role.id,
    actions: actionsFor(lost.role, chosen.attributes),
    notice: `You have been promoted to ${dead.name}'s role.`,
    room: lost.role.group ? { group: lost.role.group, text: `${chosen.name} has been promoted and can join this chat room.` } : null,
  };
}
