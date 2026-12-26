// What automod's rules read: a game as plain data (docs/rebuild/automod-plan.md,
// section 2). The rule files (rules/*.ts) are pure: no database, no clock, no
// random numbers of their own; the engine (step 8) builds this model from
// am_game_snapshot and turns the rules' outcomes into changes.
//
// Everything is by seat, never by person (old bug 16): a replacement holds
// the seat's role, orders and attributes, and an order's target is a seat.

import type { AmRole } from 'cassy-shared/api';
import { catalogRole, type Attribute, type PriestType, type RoleKey, type Side, type Targets } from 'cassy-shared/automod';

/** A template role (an AM_roles row), in the API's form, with its id. */
export type TemplateRole = AmRole & { id: number };

/** A game's template, as the rules read it (AM_template with its roles). */
export interface RuleTemplate {
  /** The players the template is for. */
  players: number;
  /** How the roles are dealt: the size of each set, in role order. */
  playerSets: number[];
  /** Roles are revealed on death. */
  roleReveal: boolean;
  /** Night 0 views are random (the game opens at Day 1, with no Night 0); off: chosen on Night 0. */
  randomN0: boolean;
  /** What the priest learns, and when. */
  priest: PriestType;
  /** A random villager becomes a Tinker at the start. */
  randomTinker: boolean;
  /** A random villager becomes a White Hat at the start. */
  randomWhiteHat: boolean;
  /** Every role of the template, by id. */
  roles: TemplateRole[];
}

/** A seat in an automod game, as the rules read it. */
export interface RuleSeat {
  /** Seats.id. */
  id: number;
  /** The seat's holder now. */
  userId: number;
  /** The holder's name, as the thread and the vote scanner know it. */
  name: string;
  alive: boolean;
  /** The template role dealt to the seat (AM_roles.id); null before the start. */
  roleId: number | null;
  /** The template role it was promoted to, if any. */
  promotedId: number | null;
  /** Its attributes (Tough, Brutal, Tinker, White Hat). */
  attributes: Attribute[];
  /** The kills a Tough seat can still survive. */
  toughLives: number;
  /** Its game actions are locked. */
  locked: boolean;
}

/** A game order given for a seat (Game_orders), as the rules read it. */
export interface RuleOrder {
  /** The seat that gave it. */
  seatId: number;
  /** The action ("Kill", "View", "Brutal Kill", "Day Kill View", …). */
  action: string;
  /** The seat it targets; null: canceled, or no target. */
  targetSeat: number | null;
  /** The game day it was given for. */
  day: number;
  /** When it was given or last changed (ms); the newest counts. */
  at: number;
}

/** [0, 1), as Math.random; the engine passes a seeded one in tests. */
export type Random = () => number;

/**
 * A random item of a list (every item equally likely: old bug 10).
 *
 * @param items - the list
 * @param random - random numbers in [0, 1)
 * @returns one item, or undefined for an empty list
 */
export function pick<T>(items: readonly T[], random: Random): T | undefined {
  return items.length === 0 ? undefined : items[Math.floor(random() * items.length)];
}

/**
 * A shuffled copy (Fisher-Yates).
 *
 * @param items - the list (not changed)
 * @param random - random numbers in [0, 1)
 * @returns the items in a random order
 */
export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** What a seat plays as now: its dealt role, or the role it was promoted to. */
export interface SeatRole {
  /** The role it acts as (promoted, else dealt). */
  role: TemplateRole;
  /** The role it was dealt. */
  dealt: TemplateRole;
  key: RoleKey;
  /** Counts with the wolves: the dealt role's, unless promoted to a role whose parity it takes. */
  parity: boolean;
  /** The dealt role's side (a promotion doesn't change it). */
  side: Side;
}

/**
 * A role of the template, by id.
 *
 * @param template - the game's template
 * @param id - the template role (AM_roles.id)
 * @returns the role
 * @throws Error when the template has no such role
 */
export function templateRole(template: RuleTemplate, id: number): TemplateRole {
  const r = template.roles.find((x) => x.id === id);
  if (!r) throw new Error(`template role ${id} isn't in the template`);
  return r;
}

/**
 * A seat's role now (old get_role_info). The promoted role brings its
 * actions, group, view, reveal and promotion list; parity follows it unless
 * the dealt role keeps its own (keepParityOnPromotion).
 *
 * @param seat - the seat
 * @param template - the game's template
 * @returns what the seat plays as now, or null before the deal
 */
export function seatRole(seat: RuleSeat, template: RuleTemplate): SeatRole | null {
  if (seat.roleId === null) return null;
  const dealt = templateRole(template, seat.roleId);
  const role = seat.promotedId === null ? dealt : templateRole(template, seat.promotedId);
  return {
    role,
    dealt,
    key: role.role,
    parity: seat.promotedId === null || dealt.keepParityOnPromotion ? dealt.parity : role.parity,
    side: dealt.side,
  };
}

/**
 * The role's name, as players see it.
 *
 * @param key - the catalog key ("seer")
 * @returns its name ("Seer")
 */
export const roleName = (key: RoleKey): string => catalogRole(key).name;

/**
 * A word with "a" or "an" before it.
 *
 * @param word - the word ("Seer", "Aux Seer")
 * @returns "a Seer", "an Aux Seer"
 */
export const withArticle = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;

/**
 * The seat's newest order for an action on a day (the later one on a tie).
 *
 * @param orders - the game's orders
 * @param seatId - the seat
 * @param action - the action ("Kill", "View", …)
 * @param day - the game day
 * @returns the order, or null when it gave none
 */
export function latestOrder(orders: readonly RuleOrder[], seatId: number, action: string, day: number): RuleOrder | null {
  let best: RuleOrder | null = null;
  for (const o of orders) {
    if (o.seatId === seatId && o.action === action && o.day === day && (best === null || o.at >= best.at)) best = o;
  }
  return best;
}

/** A seat's game actions and whom they may target. */
export interface SeatActions {
  targets: Targets;
  /** The actions, in order ("View", "Brutal Kill"). */
  actions: string[];
  group: string | null;
}

/**
 * The actions a seat gets from a role and its attributes: the role's action;
 * Brutal adds a "Brutal Kill" on living players (as the old start did).
 *
 * @param role - the template role
 * @param attributes - the seat's attributes
 * @returns its actions, whom they may target, and its group
 */
export function actionsFor(role: TemplateRole, attributes: readonly Attribute[]): SeatActions {
  const actions: string[] = role.action ? [role.action] : [];
  let targets = role.targets;
  if (attributes.includes('Brutal')) {
    actions.push('Brutal Kill');
    targets = 'alive';
  }
  return { targets, actions, group: role.group };
}
