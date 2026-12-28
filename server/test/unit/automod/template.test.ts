// Automod step 3: the role catalog, the template checks and the JSON file
// (docs/rebuild/automod-plan.md, section 7, "Template checks").
import { describe, expect, it } from 'vitest';
import { AmRole, AmTemplateDocument, type AmRole as Role } from 'cassy-shared/api';
import {
  CATALOG,
  LABELS,
  ROLE_KEYS,
  catalogRoleById,
  formatPlayerSets,
  newRole,
  parsePlayerSets,
  roleFromRow,
  roleToRow,
  templateProblems,
  templateReady,
  toDocument,
  type AmRoleRow,
  type TemplateForCheck,
} from 'cassy-shared/automod';

const role = (key: Role['role'], extra: Partial<Role> = {}): Role => ({ ...newRole(key), ...extra });

/**
 * A sound 5-player template: 3 villagers, a seer, a werewolf.
 *
 * @returns the template, as the checks read it
 */
function basic(): TemplateForCheck {
  return {
    players: 5,
    playerSets: [5],
    randomN0: false,
    priest: 'none',
    ruleset: '[b]Rules[/b]',
    roles: [
      role('werewolf', { targets: 'alive', action: 'Kill' }),
      role('seer', { targets: 'alive', action: 'View', view: { hits: ['werewolf'], show: { kind: 'role' } } }),
      role('villager'),
      role('villager'),
      role('villager'),
    ],
  };
}

const codes = (t: TemplateForCheck, level?: 'block' | 'warn') =>
  templateProblems(t)
    .filter((p) => level === undefined || p.level === level)
    .map((p) => p.code);

describe('the catalog', () => {
  it('has the 18 roles the old editor offered, each key and Cassandra role id once', () => {
    expect(CATALOG.map((r) => r.key)).toEqual([...ROLE_KEYS]);
    expect(new Set(CATALOG.map((r) => r.roleId)).size).toBe(18);
    expect(CATALOG.map((r) => r.roleId)).toEqual([2, 3, 4, 5, 6, 7, 8, 10, 13, 14, 15, 21, 22, 23, 24, 25, 26, 27]);
    expect(catalogRoleById(13)?.key).toBe('vigilante');
    expect(catalogRoleById(1)).toBeNull();
  });

  it('player-facing words say Cassandra and day kill, never Cassy or lynch', () => {
    const words = JSON.stringify([CATALOG, LABELS]);
    expect(words).not.toMatch(/cassy|lynch/i);
    expect(LABELS.priest.daykill).toMatch(/day kill/);
  });
});

describe('templateProblems', () => {
  it('a sound template has no problems', () => {
    expect(templateProblems(basic())).toEqual([]);
    expect(templateReady(basic())).toBe(true);
  });

  it('the player sets must add up to the players', () => {
    const t = { ...basic(), playerSets: [4] };
    expect(codes(t, 'block')).toContain('sets_total');
    expect(templateReady(t)).toBe(false);
  });

  it('each set needs as many roles as it draws', () => {
    const t = { ...basic(), players: 6, playerSets: [5, 1] };
    expect(codes(t, 'block')).toEqual(['set_short']);
    t.roles = [...t.roles, role('hunter', { set: 2 })];
    expect(codes(t)).toEqual([]);
  });

  it('spare roles in a set are fine', () => {
    const t = basic();
    t.roles.push(role('villager'));
    expect(codes(t)).toEqual([]);
  });

  it('a role in a set the template lacks blocks', () => {
    const t = basic();
    t.roles.push(role('hunter', { set: 2 }));
    expect(templateProblems(t)).toContainEqual(expect.objectContaining({ code: 'set_missing', role: 5 }));
  });

  it('needs players and a rule set', () => {
    expect(codes({ ...basic(), players: 0, playerSets: [0] }, 'block')).toContain('no_players');
    expect(codes({ ...basic(), ruleset: '  \n' }, 'block')).toEqual(['no_ruleset']);
  });

  it('needs a parity role', () => {
    const t = basic();
    t.roles[0] = { ...t.roles[0]!, parity: false };
    expect(codes(t, 'block')).toEqual(['no_parity']);
  });

  it('a bodyguard needs Guard, a martyr Protect, a witch Block (warnings)', () => {
    const t = basic();
    t.roles.push(role('bodyguard', { targets: 'alive', action: 'View', view: { hits: 'all', show: { kind: 'side' } } }));
    t.roles.push(role('martyr'), role('witch'));
    expect(codes(t, 'warn')).toEqual(['bodyguard_guard', 'martyr_protect', 'witch_block']);
    expect(templateReady(t)).toBe(true);
  });

  it('Guard, Protect and Block work only for their own roles (warnings)', () => {
    const t = basic();
    t.roles.push(role('villager', { targets: 'alive', action: 'Guard' }));
    expect(codes(t, 'warn')).toEqual(['guard_role']);
  });

  it('a Kill role needs a group; wolves and masons are told to group', () => {
    const t = basic();
    t.roles[0] = { ...t.roles[0]!, group: null };
    expect(codes(t, 'block')).toEqual(['kill_group']);
    expect(codes(t, 'warn')).toEqual(['needs_group']);
    t.roles.push(role('mason', { group: null }));
    expect(codes(t, 'warn')).toEqual(['needs_group', 'needs_group']);
  });

  it('no group may be called Dead Chat, in any case', () => {
    const t = basic();
    t.roles[0] = { ...t.roles[0]!, group: 'dead chat' };
    expect(codes(t, 'block')).toEqual(['group_dead_chat']);
  });

  it('a View action needs a view; an action needs targets', () => {
    const t = basic();
    t.roles[1] = { ...t.roles[1]!, view: null };
    expect(codes(t, 'block')).toEqual(['view_missing']);
    t.roles[1] = { ...t.roles[1]!, view: { hits: 'all', show: { kind: 'role' } }, targets: 'none' };
    expect(codes(t, 'block')).toEqual(['action_targets']);
  });

  it('a vigilante needs Brutal, and Brutal cannot be hidden', () => {
    const t = basic();
    t.roles.push(role('vigilante'));
    expect(codes(t, 'warn')).toEqual(['vigilante_brutal']);
    t.roles[5] = { ...t.roles[5]!, attribute: 'Brutal', attributeHidden: true };
    expect(codes(t)).toEqual(['brutal_hidden']);
  });

  it('N0 views match the template: random needs random N0 views, a chosen one needs Night 0', () => {
    const t = basic();
    t.roles[1] = { ...t.roles[1]!, n0View: { kind: 'random', exclude: ['seer'] } };
    expect(codes(t, 'block')).toEqual(['n0_random']);
    expect(codes({ ...t, randomN0: true })).toEqual([]);
    t.roles[1] = { ...t.roles[1]!, n0View: { kind: 'user_choice' } };
    expect(codes(t)).toEqual([]);
    expect(codes({ ...t, randomN0: true }, 'block')).toEqual(['n0_choice']);
    t.roles[2] = { ...t.roles[2]!, n0View: { kind: 'user_choice' } };
    expect(codes(t, 'block')).toEqual(['n0_view']);
  });

  it('priest roles and the priest type agree (warnings)', () => {
    const t = basic();
    expect(codes({ ...t, priest: 'daykill' }, 'warn')).toEqual(['priest_missing']);
    t.roles.push(role('priest'));
    expect(codes(t, 'warn')).toEqual(['priest_type']);
    expect(codes({ ...t, priest: 'choose' })).toEqual([]);
  });

  it('a random role seer needs a view; a latent seer a promotion', () => {
    const t = basic();
    t.roles.push(role('random_role_seer'), role('latent_seer'));
    expect(codes(t, 'warn')).toEqual(['rrs_view', 'latent_promotion']);
    t.roles[6] = { ...t.roles[6]!, promoteOnDeathOf: ['seer'] };
    expect(codes(t, 'warn')).toEqual(['rrs_view']);
  });
});

describe('player sets', () => {
  it('reads and writes the comma list', () => {
    expect(parsePlayerSets('7,1,1')).toEqual([7, 1, 1]);
    expect(parsePlayerSets(' 9 ')).toEqual([9]);
    expect(parsePlayerSets('7, 1')).toEqual([7, 1]);
    expect(formatPlayerSets([7, 1, 1])).toBe('7,1,1');
  });

  it('anything else is no sets (three old Edit templates)', () => {
    expect(parsePlayerSets('')).toEqual([]);
    expect(parsePlayerSets(null)).toEqual([]);
    expect(parsePlayerSets('7 1 1')).toEqual([]);
    expect(parsePlayerSets('7,,1')).toEqual([]);
  });
});

describe('the database form', () => {
  const row: AmRoleRow = {
    roleId: 3,
    side: 'Good',
    gameAction: 'alive',
    actionDesc: 'View',
    groupName: null,
    n0ViewKind: 'random',
    viewHitsAll: false,
    viewShow: 'named',
    viewShowRoleId: 2,
    viewShowText: null,
    revealKind: 'both',
    revealText: null,
    attribute: 'Tinker',
    aHidden: true,
    parity: false,
    promotionParity: 'yes',
    requireRole: 2,
    n0Knows: [10],
    n0ViewExclude: [3, 24],
    viewHits: [2, 21],
    promotion: [3],
  };

  it('a row becomes the API role, by catalog key', () => {
    expect(roleFromRow(row)).toEqual({
      role: 'seer',
      side: 'Good',
      targets: 'alive',
      action: 'View',
      group: null,
      n0Knows: ['mason'],
      n0View: { kind: 'random', exclude: ['seer', 'aux_seer'] },
      view: { hits: ['werewolf', 'wolf_cub'], show: { kind: 'named', role: 'werewolf' } },
      revealAs: { kind: 'both' },
      attribute: 'Tinker',
      attributeHidden: true,
      parity: false,
      promoteOnDeathOf: ['seer'],
      keepParityOnPromotion: true,
      set: 2,
    });
  });

  it('and back again, unchanged', () => {
    expect(roleToRow(roleFromRow(row))).toEqual(row);
    const text: AmRoleRow = {
      ...row,
      n0ViewKind: 'none',
      n0ViewExclude: [],
      viewHitsAll: true,
      viewHits: [],
      viewShow: 'text',
      viewShowRoleId: null,
      viewShowText: 'a bad guy',
      revealKind: 'text',
      revealText: 'a mystery',
    };
    expect(roleFromRow(text).view).toEqual({ hits: 'all', show: { kind: 'text', text: 'a bad guy' } });
    expect(roleToRow(roleFromRow(text))).toEqual(text);
    const none: AmRoleRow = { ...text, actionDesc: null, gameAction: 'none', viewShow: null, viewShowText: null, viewHitsAll: false };
    expect(roleFromRow(none).view).toBeNull();
    expect(roleToRow(roleFromRow(none))).toEqual(none);
  });

  it('a role outside the catalog is refused', () => {
    expect(() => roleFromRow({ ...row, roleId: 1 })).toThrow(/isn't one automod runs/);
  });
});

describe('the JSON file', () => {
  const info = {
    name: 'Basic 5',
    description: '<p>Five players.</p>',
    players: 5,
    playerSets: [5],
    roleReveal: true,
    randomN0: false,
    priest: 'none' as const,
    randomTinker: false,
    randomWhiteHat: true,
  };

  it('round trip: export, JSON text, import check', () => {
    const t = basic();
    const answerRoles = t.roles.map((r, i) => ({ ...r, id: 3000 + i, usedByGames: false }));
    const doc = toDocument({ ...info, ruleset: t.ruleset, roles: answerRoles });
    expect(doc.format).toBe('cassandra-automod-template');
    expect(doc.roles[0]).not.toHaveProperty('id');
    const back = AmTemplateDocument.parse(JSON.parse(JSON.stringify(doc)));
    expect(back).toEqual(doc);
    expect(templateProblems(back)).toEqual([]);
  });

  it('refuses another format, unknown roles, unknown fields, repeats', () => {
    const doc = toDocument({ ...info, ruleset: 'x', roles: basic().roles });
    expect(AmTemplateDocument.safeParse({ ...doc, format: 'cassandra-physics' }).success).toBe(false);
    expect(AmTemplateDocument.safeParse({ ...doc, version: 2 }).success).toBe(false);
    expect(AmTemplateDocument.safeParse({ ...doc, roles: [{ ...doc.roles[0], role: 'mayor' }] }).success).toBe(false);
    expect(AmTemplateDocument.safeParse({ ...doc, roles: [{ ...doc.roles[0], roleId: 2 }] }).success).toBe(false);
    expect(AmRole.safeParse({ ...doc.roles[0], n0Knows: ['seer', 'seer'] }).success).toBe(false);
    expect(AmRole.safeParse({ ...doc.roles[0], view: { hits: [], show: { kind: 'role' } } }).success).toBe(false);
    expect(AmRole.safeParse({ ...doc.roles[0], view: { hits: 'all', show: { kind: 'text', text: ' ' } } }).success).toBe(false);
    expect(AmRole.safeParse({ ...doc.roles[0], set: 11 }).success).toBe(false);
  });
});
