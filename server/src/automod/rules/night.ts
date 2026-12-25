// The night kill, worked out at dawn (old dawn branch of bin/automod.pl and
// protection_check). For each group (the wolves' room), the newest Kill
// order of its living members counts, a cancel included. Each target, once:
//   - a living, unblocked bodyguard guarding it saves it (not the seat it
//     guarded the night before);
//   - else a living, unblocked martyr protecting it dies in its place;
//   - a Tough seat loses a life instead of dying;
//   - the dead get "[Killed Name]" and their reveal, and a Brutal seat's
//     Brutal Kill follows.
// Then the dead seats' roles pass on (promotion), and with priest type
// "all", each living priest gets a view of every dead seat at the next dawn.
// Night 0 has no kill.
//
// Fixed old bugs: the martyr is the one named dead (2: the old post named
// the seat the martyr saved, so the scanner killed the wrong player);
// "[b]No Night Death[/b]" when no one dies (3: never posted); bodyguards and
// martyrs are found by the role played now (7); everything by seat (16).

import { Deaths, type DeathsOutcome } from './deaths.ts';
import { latestOrder, seatRole, type Random, type RuleOrder, type RuleSeat, type RuleTemplate } from './model.ts';

/** The Dawn post's line when no one died in the night. */
export const NO_NIGHT_DEATH = '[b]No Night Death[/b]\n';

/**
 * The night kill's targets: one per group with a standing Kill order, each seat once.
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the night
 * @returns the target seats, in order
 */
export function killTargets(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number): number[] {
  const newest = new Map<string, RuleOrder>();
  for (const s of seats) {
    const r = seatRole(s, template);
    if (!s.alive || !r || r.role.group === null) continue;
    const o = latestOrder(orders, s.id, 'Kill', day);
    const known = newest.get(r.role.group);
    if (o && (!known || o.at >= known.at)) newest.set(r.role.group, o);
  }
  const groups = [...new Set(template.roles.flatMap((r) => (r.group === null ? [] : [r.group])))];
  const targets: number[] = [];
  for (const g of groups) {
    const t = newest.get(g)?.targetSeat ?? null;
    if (t !== null && !targets.includes(t)) targets.push(t);
  }
  return targets;
}

/**
 * Who saves the target, if anyone.
 *
 * @param d - the step's deaths so far
 * @param target - the seat the kill aims at
 * @returns 'guarded' (a bodyguard), the martyr's seat (who dies instead), or null
 */
function protection(d: Deaths, target: number): 'guarded' | number | null {
  const living = [...d.seats.values()].filter((s) => s.alive && !d.blocked.has(s.id));
  for (const s of living) {
    const role = seatRole(s, d.template)?.role;
    if (role?.role !== 'bodyguard' || !role.action) continue;
    const guard = latestOrder(d.orders, s.id, role.action, d.day)?.targetSeat ?? null;
    if (guard === null || guard !== target) continue;
    if (d.day - 1 > 0 && latestOrder(d.orders, s.id, role.action, d.day - 1)?.targetSeat === guard) continue;
    return 'guarded';
  }
  for (const s of living) {
    const role = seatRole(s, d.template)?.role;
    if (role?.role !== 'martyr' || !role.action) continue;
    if (latestOrder(d.orders, s.id, role.action, d.day)?.targetSeat === target) return s.id;
  }
  return null;
}

/**
 * The night kill at dawn ending night `day` (day > 0).
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the night that is ending
 * @param random - random numbers in [0, 1) (promotions)
 * @returns the deaths, the Dawn post's lines, and the notices and orders they bring
 */
export function nightKill(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number, random: Random): DeathsOutcome {
  const d = new Deaths(template, seats, orders, day);
  if (day > 0) {
    for (const target of killTargets(template, seats, orders, day)) {
      if (!d.canDie(target)) continue;
      const saved = protection(d, target);
      if (saved === 'guarded') continue;
      const victim = saved ?? target;
      if (d.canDie(victim)) d.strike(victim);
    }
    if (d.out.killed.length === 0) d.out.post += NO_NIGHT_DEATH;
    d.promote(random);
    if (template.priest === 'all') {
      for (const p of d.living().filter((s) => seatRole(s, template)?.key === 'priest')) {
        for (const k of d.out.killed) d.out.orders.push({ seatId: p.id, action: 'Night Kill View', targetSeat: k, day: day + 1 });
      }
    }
  }
  return d.out;
}
