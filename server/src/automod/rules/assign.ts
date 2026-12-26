// Starting an automod game (old randomly_assign_roles, update_night_actions
// and the start in bin/automod.pl): deal the roles, give each seat its
// actions and attributes, and work out the Night 0 information.
//
// A random Night 0 view never falls on the viewer (Todd, 2026-12-25; the old
// code could show a player their own role).
//
// Fixed old bugs: spare roles in a set are drawn at random, not the first in
// table order (9); a random Tinker or White Hat can land on any villager,
// the last included (10); every seat gets a moderator chat, so a player
// with no action still hears of their attribute and Night 0 news (15; the
// engine makes the rooms).

import type { Attribute } from 'cassy-shared/automod';
import { actionsFor, pick, roleName, seatRole, shuffle, withArticle, type Random, type RuleSeat, type RuleTemplate, type SeatActions } from './model.ts';
import { viewText } from './views.ts';

/** A seat at the start, as the deal reads it. */
export interface StartSeat {
  /** Seats.id. */
  id: number;
  /** Its holder. */
  userId: number;
  /** The holder's name. */
  name: string;
}

/** What the deal gave one seat. */
export interface DealtSeat {
  seatId: number;
  /** The template role dealt (AM_roles.id). */
  roleId: number;
  /** Its role's attribute, plus a random Tinker or White Hat. */
  attributes: Attribute[];
  /** The kills a Tough seat survives. */
  toughLives: number;
  /** Its game actions and whom they may target. */
  actions: SeatActions;
  /** For the moderator's view of the seat: its attributes ("Tough, Tinker"). */
  modComment: string | null;
}

/** Everything the start decides. */
export interface StartOutcome {
  /** Each seat's deal. */
  dealt: DealtSeat[];
  /** One chat room per group of the dealt roles, with its seats. */
  groupRooms: { group: string; seatIds: number[] }[];
  /** Lines from Cassandra in each seat's moderator chat, in order. */
  notices: { seatId: number; text: string }[];
  /** Random N0 views: the game opens at Day 1; else at Night 0. */
  opensAt: 'night0' | 'day1';
}

/** The order form line every seat with an action gets. */
export const ORDER_FORM_NOTICE = 'Use the game order form to give your orders. You can change your mind until the deadline; the last one you give counts.';

/** The line for a random Night 0 view with no one it may fall on. */
export const NO_N0_VIEW = 'There was no one your Night 0 view could fall on, so you have no Night 0 view.';

/**
 * Deal the template's roles to the seats: from each player set, as many
 * roles as the set draws, chosen at random; then shuffled onto the seats.
 *
 * @param template - the game's template
 * @param seatIds - the seats to deal to
 * @param random - random numbers in [0, 1)
 * @returns each seat's template role
 */
export function dealRoles(template: RuleTemplate, seatIds: readonly number[], random: Random): { seatId: number; roleId: number }[] {
  const roles: number[] = [];
  template.playerSets.forEach((count, i) => {
    const inSet = template.roles.filter((r) => r.set === i + 1).map((r) => r.id);
    if (inSet.length < count) throw new Error(`set ${i + 1} draws ${count} roles but has ${inSet.length}`);
    roles.push(...shuffle(inSet, random).slice(0, count));
  });
  if (roles.length !== seatIds.length) throw new Error(`the template deals ${roles.length} roles for ${seatIds.length} seats`);
  const seats = shuffle(seatIds, random);
  return seats.map((seatId, i) => ({ seatId, roleId: roles[i]! }));
}

/**
 * Everything the start decides: the deal, random Tinker and White Hat,
 * group rooms, Night 0 knowledge and views, and whether the game opens at
 * Night 0 or Day 1.
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param random - random numbers in [0, 1)
 * @returns what the start does
 */
export function startGame(template: RuleTemplate, seats: readonly StartSeat[], random: Random): StartOutcome {
  const deal = dealRoles(template, seats.map((s) => s.id), random);
  const roleOf = new Map(deal.map((d) => [d.seatId, template.roles.find((r) => r.id === d.roleId)!]));
  const attrs = new Map<number, Attribute[]>(deal.map((d) => [d.seatId, roleOf.get(d.seatId)!.attribute ? [roleOf.get(d.seatId)!.attribute!] : []]));

  // A random Tinker and White Hat, each on any villager (hidden).
  const villagers = deal.filter((d) => roleOf.get(d.seatId)!.role === 'villager').map((d) => d.seatId);
  for (const [on, attribute] of [[template.randomTinker, 'Tinker'], [template.randomWhiteHat, 'White Hat']] as const) {
    const seatId = on ? pick(villagers, random) : undefined;
    if (seatId !== undefined && !attrs.get(seatId)!.includes(attribute)) attrs.get(seatId)!.push(attribute);
  }

  const dealt: DealtSeat[] = deal.map((d) => {
    const role = roleOf.get(d.seatId)!;
    const attributes = attrs.get(d.seatId)!;
    return {
      seatId: d.seatId,
      roleId: d.roleId,
      attributes,
      toughLives: attributes.includes('Tough') ? 1 : 0,
      actions: actionsFor(role, attributes),
      modComment: attributes.length > 0 ? attributes.join(', ') : null,
    };
  });

  // The game as it stands once dealt, for the Night 0 views.
  const bySeat = new Map(seats.map((s) => [s.id, s]));
  const ruleSeats: RuleSeat[] = dealt.map((d) => ({
    id: d.seatId,
    userId: bySeat.get(d.seatId)!.userId,
    name: bySeat.get(d.seatId)!.name,
    alive: true,
    roleId: d.roleId,
    promotedId: null,
    attributes: d.attributes,
    toughLives: d.toughLives,
    locked: false,
  }));
  ruleSeats.sort((a, b) => a.id - b.id);

  const notices: { seatId: number; text: string }[] = [];
  for (const s of ruleSeats) {
    const d = dealt.find((x) => x.seatId === s.id)!;
    const role = roleOf.get(s.id)!;
    if (d.actions.actions.length > 0) notices.push({ seatId: s.id, text: ORDER_FORM_NOTICE });
    if (role.attribute && !role.attributeHidden) notices.push({ seatId: s.id, text: `You have ${withArticle(role.attribute)} attribute.` });
  }

  // Random Night 0 views: a random other seat, not of the listed roles nor a
  // Tinker (Todd, 2026-12-25: never the viewer, whatever the template says).
  if (template.randomN0) {
    for (const s of ruleSeats) {
      const role = roleOf.get(s.id)!;
      if (role.n0View.kind !== 'random' || !role.view) continue;
      const exclude = role.n0View.exclude;
      const candidates = ruleSeats.filter(
        (t) => t.id !== s.id && !exclude.includes(roleOf.get(t.id)!.role) && !t.attributes.includes('Tinker'),
      );
      const target = pick(candidates, random);
      notices.push({ seatId: s.id, text: target ? viewText(role, target, template) : NO_N0_VIEW });
    }
  }

  // Night 0 knowledge: who holds the listed roles.
  for (const s of ruleSeats) {
    const role = roleOf.get(s.id)!;
    if (role.n0Knows.length === 0) continue;
    const lines = role.n0Knows.flatMap((key) =>
      ruleSeats.filter((t) => seatRole(t, template)!.dealt.role === key).map((t) => `${t.name} is ${withArticle(roleName(key))}.`),
    );
    if (lines.length > 0) notices.push({ seatId: s.id, text: lines.join('\n') });
  }

  // Group rooms, in the template's order of first appearance.
  const groupRooms: { group: string; seatIds: number[] }[] = [];
  for (const r of template.roles) {
    if (r.group === null || groupRooms.some((g) => g.group === r.group)) continue;
    const seatIds = dealt.filter((d) => d.actions.group === r.group).map((d) => d.seatId).sort((a, b) => a - b);
    if (seatIds.length > 0) groupRooms.push({ group: r.group, seatIds });
  }

  return { dealt, groupRooms, notices, opensAt: template.randomN0 ? 'day1' : 'night0' };
}
