// Shared pieces for the automod rule tests: a seeded random, a role maker
// and a small template like the starter rule set's.
import type { ActivitySeat } from '../../../src/automod/rules/activity.ts';
import type { RuleSeat, RuleTemplate, TemplateRole } from '../../../src/automod/rules/model.ts';

/**
 * A seeded random in [0, 1) (mulberry32), so every run deals the same.
 *
 * @param seed - any whole number
 * @returns a random function, the same sequence for the same seed
 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A random that gives these values in turn (then 0).
 *
 * @param values - the numbers to give, each in [0, 1)
 * @returns a random function
 */
export function fixed(...values: number[]): () => number {
  let i = 0;
  return () => values[i++] ?? 0;
}

let nextId = 100;

/**
 * A template role for a test: a Good role with no action, changed by `over`; ids count up from 100.
 *
 * @param over - the fields to set (role is required)
 * @returns the role
 */
export function role(over: Partial<TemplateRole> & Pick<TemplateRole, 'role'>): TemplateRole {
  return {
    id: nextId++,
    side: 'Good',
    targets: 'none',
    action: null,
    group: null,
    n0Knows: [],
    n0View: { kind: 'none' },
    view: null,
    revealAs: { kind: 'role' },
    attribute: null,
    attributeHidden: false,
    parity: false,
    promoteOnDeathOf: [],
    keepParityOnPromotion: false,
    set: 1,
    ...over,
  };
}

/**
 * Nine players: two wolves, a seer, a sorcerer, a priest, a hunter, villagers; set 2 draws one of two.
 *
 * @param over - template settings to change
 * @returns the template
 */
export function starterTemplate(over: Partial<RuleTemplate> = {}): RuleTemplate {
  const wolf = { role: 'werewolf', side: 'Evil', targets: 'alive', action: 'Kill', group: 'Wolves', parity: true } as const;
  return {
    players: 9,
    playerSets: [8, 1],
    roleReveal: false,
    randomN0: false,
    priest: 'choose',
    randomTinker: false,
    randomWhiteHat: false,
    roles: [
      role({ id: 1, ...wolf }),
      role({ id: 2, ...wolf }),
      role({
        id: 3,
        role: 'seer',
        targets: 'alive',
        action: 'View',
        n0View: { kind: 'random', exclude: ['werewolf'] },
        view: { hits: ['werewolf'], show: { kind: 'named', role: 'werewolf' } },
      }),
      role({
        id: 4,
        role: 'sorcerer',
        side: 'Evil',
        targets: 'alive',
        action: 'View',
        n0Knows: ['werewolf'],
        view: { hits: ['seer'], show: { kind: 'named', role: 'seer' } },
      }),
      role({ id: 5, role: 'priest', targets: 'dead', action: 'View', view: { hits: 'all', show: { kind: 'role' } } }),
      role({ id: 6, role: 'hunter' }),
      role({ id: 7, role: 'villager' }),
      role({ id: 8, role: 'villager' }),
      role({ id: 9, role: 'villager', attribute: 'Tough', set: 2 }),
      role({ id: 10, role: 'villager', attribute: 'Brutal', attributeHidden: true, set: 2 }),
    ],
    ...over,
  };
}

/**
 * Seats 1..n for the given roles, in order, all alive (players P1..Pn, users 1001..).
 *
 * @param template - the template the roles are from
 * @param roleIds - each seat's role, in seat order
 * @param over - fields to change, per seat
 * @returns the seats
 */
export function seatsFor(template: RuleTemplate, roleIds: number[], over: Partial<RuleSeat>[] = []): RuleSeat[] {
  return roleIds.map((roleId, i) => ({
    id: i + 1,
    userId: 1000 + i + 1,
    name: `P${i + 1}`,
    alive: true,
    roleId,
    promotedId: null,
    attributes: template.roles.find((r) => r.id === roleId)?.attribute ? [template.roles.find((r) => r.id === roleId)!.attribute!] : [],
    toughLives: 0,
    locked: false,
    ...over[i],
  }));
}

/**
 * Seats for the activity check: held since two days before the last dawn.
 *
 * @returns the last dawn and a maker for seats around it
 */
export function activityFixture() {
  const lastDawn = Temporal.Instant.from('2027-01-10T15:01:00Z');
  const seat = (id: number, over: Partial<ActivitySeat>): ActivitySeat => ({
    id,
    alive: true,
    needReplace: false,
    heldSince: lastDawn.subtract({ hours: 48 }),
    lastPost: null,
    ...over,
  });
  return { lastDawn, seat };
}
