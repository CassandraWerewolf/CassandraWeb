// Witches (old is_blocked and lock_witches): a living witch's Block order
// stops its target's night actions (views, guards, protects and Brutal
// Kills), unless she blocks the same seat she blocked the night before, or
// is blocked herself. Two witches who block each other are both blocked.
//
// Fixed old bugs: witches are found by the role they play now, promoted
// ones too (7); orders and targets are seats (16); a block that works no
// longer locks the witch's orders at dawn, a lock the dawn reset undid at
// once (12); and blocks that go round in a circle no longer loop forever.

import { latestOrder, seatRole, type RuleOrder, type RuleSeat, type RuleTemplate } from './model.ts';

/**
 * The seat a witch blocks tonight, if her order counts (not the seat she
 * blocked the night before).
 *
 * @param template - the game's template
 * @param seat - a seat
 * @param orders - the game's orders
 * @param day - the night
 * @returns the blocked seat, or null (not a witch, no order, or a repeat)
 */
function witchTarget(template: RuleTemplate, seat: RuleSeat, orders: readonly RuleOrder[], day: number): number | null {
  const role = seatRole(seat, template)?.role;
  if (!seat.alive || role?.role !== 'witch' || !role.action) return null;
  const target = latestOrder(orders, seat.id, role.action, day)?.targetSeat ?? null;
  if (target === null) return null;
  if (day > 1 && latestOrder(orders, seat.id, role.action, day - 1)?.targetSeat === target) return null;
  return target;
}

/**
 * The witches' blocks tonight.
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the night
 * @returns witch seat → the seat she targets
 */
export function witchOrders(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const s of seats) {
    const target = witchTarget(template, s, orders, day);
    if (target !== null) out.set(s.id, target);
  }
  return out;
}

/**
 * Every seat whose night actions are blocked tonight (a blocked witch's
 * block doesn't work; blocks in a circle are settled without looping).
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the night
 * @returns the blocked seats
 */
export function blockedSeats(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number): Set<number> {
  const blocks = witchOrders(template, seats, orders, day);
  const blockersOf = (seatId: number): number[] => [...blocks].filter(([, t]) => t === seatId).map(([w]) => w);
  const reaches = (from: number, to: number): boolean => {
    const seen = new Set<number>();
    let at: number | undefined = from;
    while (at !== undefined && !seen.has(at)) {
      seen.add(at);
      at = blocks.get(at);
      if (at === to) return true;
    }
    return false;
  };
  // A witch's block works unless a working block from outside her circle stops her.
  const works = new Map<number, boolean>();
  const blockWorks = (witch: number): boolean => {
    const known = works.get(witch);
    if (known !== undefined) return known;
    const result = !blockersOf(witch).some((b) => !(reaches(b, witch) && reaches(witch, b)) && blockWorks(b));
    works.set(witch, result);
    return result;
  };
  const out = new Set<number>();
  for (const [witch, target] of blocks) if (blockWorks(witch)) out.add(target);
  return out;
}

/** The line a witch gets when her orders are locked. */
export const ORDERS_LOCKED = 'Your order ability has been locked.';

/**
 * Witches whose order tonight targets a seat killed by the day kill: their
 * orders are locked (old lock_witches).
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the day (its night's orders are read)
 * @param victim - the seat the day kill fell on
 * @returns the witch seats to lock
 */
export function witchesToLock(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number, victim: number): number[] {
  return seats
    .filter((s) => {
      const role = seatRole(s, template)?.role;
      return s.alive && role?.role === 'witch' && role.action !== null && latestOrder(orders, s.id, role.action, day)?.targetSeat === victim;
    })
    .map((s) => s.id);
}
