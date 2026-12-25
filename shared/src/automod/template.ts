// Template checks and the change between the database's form of a template
// role and the API's. Pure functions: the editor shows the problems as the
// owner works, and the server runs the same checks before a template leaves
// Edit mode.
import type { AmRole, AmTemplateDocument, AmTemplateInfo } from '../api/automod.ts';
import {
  catalogueRole,
  catalogueRoleById,
  DEAD_CHAT_NAME,
  type Action,
  type Attribute,
  type N0ViewKind,
  type PriestType,
  type RevealKind,
  type RoleKey,
  type Side,
  type Targets,
  type ViewShowKind,
} from './catalogue.ts';

// ---- Checks ----

export interface TemplateProblem {
  /** block: the template can't leave Edit mode; warn: shown in the editor only. */
  level: 'block' | 'warn';
  code: string;
  message: string;
  /** The role it is about (its index in roles), if any. */
  role?: number;
}

/** What the checks read. */
export interface TemplateForCheck {
  players: number;
  playerSets: number[];
  randomN0: boolean;
  priest: PriestType;
  ruleset: string;
  roles: AmRole[];
}

const PRIEST_ROLE: RoleKey = 'priest';

/**
 * Everything wrong with a template. The "block" problems stop it leaving
 * Edit mode: the old editor's three rules (the sets add up, enough roles,
 * a rule set) and the ones the engine can't run. The "warn" problems are the
 * old editor's help notes.
 */
export function templateProblems(t: TemplateForCheck): TemplateProblem[] {
  const out: TemplateProblem[] = [];
  const block = (code: string, message: string, role?: number) => out.push({ level: 'block', code, message, ...(role === undefined ? {} : { role }) });
  const warn = (code: string, message: string, role?: number) => out.push({ level: 'warn', code, message, ...(role === undefined ? {} : { role }) });

  // The template.
  if (t.players < 1) block('no_players', 'Set the number of players.');
  const total = t.playerSets.reduce((a, b) => a + b, 0);
  if (total !== t.players) {
    block('sets_total', `The player sets add up to ${total}, not ${t.players} players.`);
  }
  t.playerSets.forEach((need, i) => {
    const have = t.roles.filter((r) => r.set === i + 1).length;
    if (have < need) block('set_short', `Set ${i + 1} draws ${need} ${need === 1 ? 'role' : 'roles'} but has ${have}.`);
  });
  if (t.ruleset.trim() === '') block('no_ruleset', 'Write the rule set: it is the first post of each game.');
  if (!t.roles.some((r) => r.parity)) {
    block('no_parity', 'No role counts for parity, so the game would end at once. Tick Parity for the wolves.');
  }
  const priests = t.roles.some((r) => r.role === PRIEST_ROLE);
  if (priests && t.priest === 'none') warn('priest_type', 'There is a priest: choose the priest type.');
  if (!priests && t.priest !== 'none') warn('priest_missing', 'The priest type is set but there is no priest.');

  // Each role.
  t.roles.forEach((r, i) => {
    const name = catalogueRole(r.role).name;
    if (r.set > t.playerSets.length) {
      block('set_missing', `${name} is in set ${r.set}, but the template has ${t.playerSets.length} ${t.playerSets.length === 1 ? 'set' : 'sets'}.`, i);
    }
    if (r.action === 'Kill' && r.group === null) {
      block('kill_group', `${name} has a Kill action, so it needs a group: the group's newest Kill order is the night kill.`, i);
    }
    if (r.group !== null && r.group.toLowerCase() === DEAD_CHAT_NAME.toLowerCase()) {
      block('group_dead_chat', `No group may be called ${DEAD_CHAT_NAME}.`, i);
    }
    if (r.action === 'View' && r.view === null) block('view_missing', `${name} has a View action: say what a view shows.`, i);
    if (r.action !== null && r.targets === 'none') block('action_targets', `${name} has an action: say whom it may target.`, i);
    if (r.n0View.kind === 'random' && !t.randomN0) {
      block('n0_random', `${name} has a random N0 view, but the template's random N0 views are off.`, i);
    }
    if (r.n0View.kind === 'user_choice' && t.randomN0) {
      block('n0_choice', `${name} chooses its N0 view, but with random N0 views the game opens at Day 1, with no Night 0.`, i);
    }
    if (r.n0View.kind !== 'none' && r.view === null) block('n0_view', `${name} has an N0 view: say what a view shows.`, i);
    if (r.attribute === 'Brutal' && r.attributeHidden) {
      block('brutal_hidden', `${name} is Brutal: the player must know, to give the Brutal Kill order.`, i);
    }

    switch (r.role) {
      case 'bodyguard':
        if (r.action !== 'Guard') warn('bodyguard_guard', 'A bodyguard needs the Guard action.', i);
        break;
      case 'martyr':
        if (r.action !== 'Protect') warn('martyr_protect', 'A martyr needs the Protect action.', i);
        break;
      case 'witch':
        if (r.action !== 'Block') warn('witch_block', 'A witch needs the Block action.', i);
        break;
      case 'vigilante':
        if (r.attribute !== 'Brutal') warn('vigilante_brutal', 'A vigilante needs the Brutal attribute.', i);
        break;
      case 'werewolf':
      case 'mason':
        if (r.group === null) warn('needs_group', `Put the ${name.toLowerCase()}s in a group.`, i);
        break;
      case 'random_role_seer':
        if (r.view === null) warn('rrs_view', 'A random role seer needs a view.', i);
        break;
      case 'latent_seer':
        if (r.promoteOnDeathOf.length === 0) warn('latent_promotion', 'A latent seer is promoted on the death of the seer: set it.', i);
        break;
    }
    if (r.action === 'Guard' && r.role !== 'bodyguard') warn('guard_role', `Only a bodyguard's Guard works; ${name} has it.`, i);
    if (r.action === 'Protect' && r.role !== 'martyr') warn('protect_role', `Only a martyr's Protect works; ${name} has it.`, i);
    if (r.action === 'Block' && r.role !== 'witch') warn('block_role', `Only a witch's Block works; ${name} has it.`, i);
  });
  return out;
}

/** True when nothing stops the template leaving Edit mode. */
export const templateReady = (t: TemplateForCheck): boolean => !templateProblems(t).some((p) => p.level === 'block');

// ---- The database's form ----

/** AM_template.num_player_sets ("7,1,1") as numbers; [] when it isn't a list. */
export function parsePlayerSets(text: string | null): number[] {
  if (text === null || !/^\s*\d+(\s*,\s*\d+)*\s*$/.test(text)) return [];
  return text.split(',').map((s) => Number(s.trim()));
}

export const formatPlayerSets = (sets: number[]): string => sets.join(',');

/** An AM_roles row and its AM_role_lists, as the procedures send and take them. */
export interface AmRoleRow {
  /** Roles.id */
  roleId: number;
  side: Side;
  gameAction: Targets;
  actionDesc: Action | null;
  groupName: string | null;
  n0ViewKind: N0ViewKind;
  viewHitsAll: boolean;
  viewShow: ViewShowKind | null;
  viewShowRoleId: number | null;
  viewShowText: string | null;
  revealKind: RevealKind;
  revealText: string | null;
  attribute: Attribute | null;
  aHidden: boolean;
  parity: boolean;
  promotionParity: 'yes' | 'no';
  requireRole: number;
  /** AM_role_lists, as Roles ids. */
  n0Knows: number[];
  n0ViewExclude: number[];
  viewHits: number[];
  promotion: number[];
}

function keyOf(roleId: number): RoleKey {
  const r = catalogueRoleById(roleId);
  if (!r) throw new Error(`Role ${roleId} isn't one automod runs.`);
  return r.key;
}

const keysOf = (ids: number[]): RoleKey[] => [...new Set(ids.map(keyOf))];
const idsOf = (keys: RoleKey[]): number[] => keys.map((k) => catalogueRole(k).roleId);

/** A database role as the API's. Throws for a role id outside the catalogue (none in the data). */
export function roleFromRow(row: AmRoleRow): AmRole {
  let view: AmRole['view'] = null;
  if (row.viewShow !== null) {
    const show: NonNullable<AmRole['view']>['show'] =
      row.viewShow === 'named'
        ? { kind: 'named', role: keyOf(row.viewShowRoleId ?? 0) }
        : row.viewShow === 'text'
          ? { kind: 'text', text: row.viewShowText ?? '' }
          : { kind: row.viewShow };
    view = { hits: row.viewHitsAll ? 'all' : keysOf(row.viewHits), show };
  }
  return {
    role: keyOf(row.roleId),
    side: row.side,
    targets: row.gameAction,
    action: row.actionDesc,
    group: row.groupName,
    n0Knows: keysOf(row.n0Knows),
    n0View: row.n0ViewKind === 'random' ? { kind: 'random', exclude: keysOf(row.n0ViewExclude) } : { kind: row.n0ViewKind },
    view,
    revealAs: row.revealKind === 'text' ? { kind: 'text', text: row.revealText ?? '' } : { kind: row.revealKind },
    attribute: row.attribute,
    attributeHidden: row.aHidden,
    parity: row.parity,
    promoteOnDeathOf: keysOf(row.promotion),
    keepParityOnPromotion: row.promotionParity === 'yes',
    set: row.requireRole,
  };
}

/** An API role as the database's. */
export function roleToRow(role: AmRole): AmRoleRow {
  const show = role.view?.show ?? null;
  return {
    roleId: catalogueRole(role.role).roleId,
    side: role.side,
    gameAction: role.targets,
    actionDesc: role.action,
    groupName: role.group,
    n0ViewKind: role.n0View.kind,
    viewHitsAll: role.view?.hits === 'all',
    viewShow: show?.kind ?? null,
    viewShowRoleId: show?.kind === 'named' ? catalogueRole(show.role).roleId : null,
    viewShowText: show?.kind === 'text' ? show.text : null,
    revealKind: role.revealAs.kind,
    revealText: role.revealAs.kind === 'text' ? role.revealAs.text : null,
    attribute: role.attribute,
    aHidden: role.attributeHidden,
    parity: role.parity,
    promotionParity: role.keepParityOnPromotion ? 'yes' : 'no',
    requireRole: role.set,
    n0Knows: idsOf(role.n0Knows),
    n0ViewExclude: role.n0View.kind === 'random' ? idsOf(role.n0View.exclude) : [],
    viewHits: role.view && role.view.hits !== 'all' ? idsOf(role.view.hits) : [],
    promotion: idsOf(role.promoteOnDeathOf),
  };
}

/** A new role's starting values, for the editor's Add button. */
export function newRole(key: RoleKey, set = 1): AmRole {
  const wolf = key === 'werewolf';
  return {
    role: key,
    side: catalogueRole(key).side,
    targets: 'none',
    action: null,
    group: wolf ? 'Wolves' : key === 'mason' ? 'Masons' : null,
    n0Knows: [],
    n0View: { kind: 'none' },
    view: null,
    revealAs: { kind: 'role' },
    attribute: null,
    attributeHidden: false,
    parity: wolf,
    promoteOnDeathOf: [],
    keepParityOnPromotion: false,
    set,
  };
}

/** The template's info and roles as the JSON file. */
export function toDocument(t: AmTemplateInfo & { ruleset: string; roles: AmRole[] }): AmTemplateDocument {
  return {
    format: 'cassandra-automod-template',
    version: 1,
    name: t.name,
    description: t.description,
    players: t.players,
    playerSets: t.playerSets,
    roleReveal: t.roleReveal,
    randomN0: t.randomN0,
    priest: t.priest,
    randomTinker: t.randomTinker,
    randomWhiteHat: t.randomWhiteHat,
    ruleset: t.ruleset,
    roles: t.roles.map(stripRole),
  };
}

/** Just the AmRole fields (an answer's role also has id and usedByGames). */
function stripRole(r: AmRole): AmRole {
  return {
    role: r.role,
    side: r.side,
    targets: r.targets,
    action: r.action,
    group: r.group,
    n0Knows: r.n0Knows,
    n0View: r.n0View,
    view: r.view,
    revealAs: r.revealAs,
    attribute: r.attribute,
    attributeHidden: r.attributeHidden,
    parity: r.parity,
    promoteOnDeathOf: r.promoteOnDeathOf,
    keepParityOnPromotion: r.keepParityOnPromotion,
    set: r.set,
  };
}
