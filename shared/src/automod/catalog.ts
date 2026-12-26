// Automod's role catalog, written once (Todd, 2026-12-25: the template
// editor's options ARE the automod rules). The template editor offers these
// roles and options, the checks before a template leaves Edit mode read
// them, and the engine (server/src/automod) acts on them. A port of the
// $roles and $rules lists in werewolf/automod/edit_functions.php, with the
// options of its dropdowns.
//
// Each role is named by a key (used in the JSON file and the API) and keeps
// its Cassandra role id (Roles.id), which the database stores.

/** The roles automod can run, in the old editor's order. */
export const ROLE_KEYS = [
  'werewolf',
  'seer',
  'villager',
  'hunter',
  'bodyguard',
  'priest',
  'sorcerer',
  'mason',
  'vigilante',
  'witch',
  'traitor',
  'wolf_cub',
  'cultist',
  'martyr',
  'aux_seer',
  'white_hat',
  'random_role_seer',
  'latent_seer',
] as const;
/** A role's catalog key: see {@link ROLE_KEYS}. */
export type RoleKey = (typeof ROLE_KEYS)[number];

/** The sides a role may be on. */
export const SIDES = ['Good', 'Evil', 'Other'] as const;
/** A role's side: see {@link SIDES}. */
export type Side = (typeof SIDES)[number];

/** Who an action may target (Seats.game_action). */
export const TARGETS = ['none', 'alive', 'dead', 'all'] as const;
/** Whom an action may target: see {@link TARGETS}. */
export type Targets = (typeof TARGETS)[number];

/** The actions the engine carries out (AM_roles.action_desc). */
export const ACTIONS = ['Kill', 'View', 'Guard', 'Protect', 'Block'] as const;
/** A night action: see {@link ACTIONS}. */
export type Action = (typeof ACTIONS)[number];

/**
 * A seat's attributes: Brutal (kills as it dies), Tough (survives kills),
 * Tinker (views of it are reversed), White Hat (revealed at death).
 */
export const ATTRIBUTES = ['Brutal', 'Tough', 'Tinker', 'White Hat'] as const;
/** A seat's attribute: see {@link ATTRIBUTES}. */
export type Attribute = (typeof ATTRIBUTES)[number];

/** What a template's priest learns, and when (AM_template.priest_type); LABELS.priest words each. */
export const PRIEST_TYPES = ['none', 'choose', 'daykill', 'all', 'passive'] as const;
/** A priest type: see {@link PRIEST_TYPES}. */
export type PriestType = (typeof PRIEST_TYPES)[number];

/** A role's Night 0 view: none, chosen by the player, or random. */
export const N0_VIEW_KINDS = ['none', 'user_choice', 'random'] as const;
/** A Night 0 view kind: see {@link N0_VIEW_KINDS}. */
export type N0ViewKind = (typeof N0_VIEW_KINDS)[number];

/** What a view shows: the role, the side, a named role, or the owner's words. */
export const VIEW_SHOW_KINDS = ['role', 'side', 'named', 'text'] as const;
/** What a view shows: see {@link VIEW_SHOW_KINDS}. */
export type ViewShowKind = (typeof VIEW_SHOW_KINDS)[number];

/** What a death reveals in the thread, when the template reveals. */
export const REVEAL_KINDS = ['none', 'role', 'side', 'both', 'text'] as const;
/** What a death reveals: see {@link REVEAL_KINDS}. */
export type RevealKind = (typeof REVEAL_KINDS)[number];

/** A template's modes: Edit (being written), Test (its owner and admins may start games), Active (anyone may start a game). */
export const TEMPLATE_MODES = ['Edit', 'Test', 'Active'] as const;
/** A template mode: see {@link TEMPLATE_MODES}. */
export type TemplateMode = (typeof TEMPLATE_MODES)[number];

/**
 * What the engine does with a role beyond its fields (action, group, view,
 * attribute, parity). Most roles are plain: their fields say it all.
 */
export type RoleRule =
  | 'plain'
  /** Good wins at parity while as many hunters live as wolves. */
  | 'hunter'
  /** Guard saves the night kill target (not the same player two nights running). */
  | 'bodyguard'
  /** Gets views by the template's priest type. */
  | 'priest'
  /** Block stops the target's night action. */
  | 'witch'
  /** Protect: dies in the night kill target's place. */
  | 'martyr'
  /** Revealed at death even when the template doesn't reveal. */
  | 'white_hat'
  /** Views a random player who voted for them that day. */
  | 'random_role_seer'
  /** May get the random Tinker or White Hat. */
  | 'villager';

/** One role of the catalog. */
export interface CatalogRole {
  /** Its key in the API and the JSON file. */
  key: RoleKey;
  /** Roles.id */
  roleId: number;
  /** The name the editor shows. */
  name: string;
  /** What the owner must know, for the editor (empty: nothing special). */
  help: string;
  /** The side a new role of this kind starts on (the most common in the old templates). */
  side: Side;
  /** What the engine does with it beyond its fields. */
  rule: RoleRule;
}

/** Every role automod can run, in the old editor's order. */
export const CATALOG: readonly CatalogRole[] = [
  { key: 'werewolf', roleId: 2, name: 'Werewolf', side: 'Evil', rule: 'plain', help: 'Put the wolves in a group: the group is their chat room, and one wolf\'s Kill order is enough for the group.' },
  { key: 'seer', roleId: 3, name: 'Seer', side: 'Good', rule: 'plain', help: '' },
  { key: 'villager', roleId: 4, name: 'Villager', side: 'Good', rule: 'villager', help: '' },
  { key: 'hunter', roleId: 5, name: 'Hunter', side: 'Good', rule: 'hunter', help: 'Good wins when the hunters alive are as many as the wolves at parity.' },
  { key: 'bodyguard', roleId: 6, name: 'Bodyguard', side: 'Good', rule: 'bodyguard', help: 'Saves the night kill target. Needs the Guard action. Can\'t guard the same player two nights running.' },
  { key: 'priest', roleId: 7, name: 'Priest', side: 'Good', rule: 'priest', help: 'Choose the priest type in the template\'s settings, and give the priest a view.' },
  { key: 'sorcerer', roleId: 8, name: 'Sorcerer', side: 'Evil', rule: 'plain', help: '' },
  { key: 'mason', roleId: 10, name: 'Mason', side: 'Good', rule: 'plain', help: 'Put the masons in a group so they can talk.' },
  { key: 'vigilante', roleId: 13, name: 'Vigilante', side: 'Good', rule: 'plain', help: 'Give the vigilante the Brutal attribute.' },
  { key: 'witch', roleId: 14, name: 'Witch', side: 'Evil', rule: 'witch', help: 'Blocks the night action of her target. Needs the Block action. Can\'t block the same player two nights running.' },
  { key: 'traitor', roleId: 15, name: 'Traitor', side: 'Evil', rule: 'plain', help: '' },
  { key: 'wolf_cub', roleId: 21, name: 'Wolf Cub', side: 'Evil', rule: 'plain', help: '' },
  { key: 'cultist', roleId: 22, name: 'Cultist', side: 'Evil', rule: 'plain', help: '' },
  { key: 'martyr', roleId: 23, name: 'Martyr', side: 'Good', rule: 'martyr', help: 'Dies in place of the night kill target. Needs the Protect action.' },
  { key: 'aux_seer', roleId: 24, name: 'Aux Seer', side: 'Good', rule: 'plain', help: 'For seers who see the extra evil roles rather than wolves.' },
  { key: 'white_hat', roleId: 25, name: 'White Hat', side: 'Good', rule: 'white_hat', help: 'Revealed as "Reveal as" says at death, even when the template doesn\'t reveal roles.' },
  { key: 'random_role_seer', roleId: 26, name: 'Random Role Seer', side: 'Evil', rule: 'random_role_seer', help: 'Give it a view. Cassandra picks its target at random from the players who voted for it that day.' },
  { key: 'latent_seer', roleId: 27, name: 'Latent Seer', side: 'Good', rule: 'plain', help: 'Set it to be promoted on the death of the seer.' },
];

const BY_KEY = new Map(CATALOG.map((r) => [r.key, r]));
const BY_ROLE_ID = new Map(CATALOG.map((r) => [r.roleId, r]));

/**
 * The catalog role with this key.
 *
 * @param key - the role's key
 * @returns the role
 */
export function catalogRole(key: RoleKey): CatalogRole {
  return BY_KEY.get(key)!;
}

/**
 * The catalog role with this Roles.id.
 *
 * @param roleId - a Roles.id
 * @returns the role, or null for a role automod can't run
 */
export function catalogRoleById(roleId: number): CatalogRole | null {
  return BY_ROLE_ID.get(roleId) ?? null;
}

/**
 * The Cassandra role id (Roles.id) of a catalog key.
 *
 * @param key - the role's key
 * @returns its Roles.id
 */
export const roleIdOf = (key: RoleKey): number => catalogRole(key).roleId;

/** The words of each option, for the editor. */
export const LABELS = {
  targets: { none: 'No targets', alive: 'Living players', dead: 'Dead players', all: 'Any player' } satisfies Record<Targets, string>,
  priest: {
    none: 'No priest in the game',
    choose: 'The priest chooses a dead player to view',
    daykill: 'The priest gets every day kill victim\'s view',
    all: 'The priest gets every death\'s view',
    passive: 'Passive: roles are revealed while a priest lives',
  } satisfies Record<PriestType, string>,
  n0View: { none: 'No N0 view', user_choice: 'The player chooses their N0 view', random: 'A random N0 view, but not of:' } satisfies Record<N0ViewKind, string>,
  viewShow: { role: 'The player\'s role', side: 'The player\'s side', named: 'A role I choose', text: 'My own words' } satisfies Record<ViewShowKind, string>,
  reveal: { none: 'Not revealed', role: 'Role', side: 'Side', both: 'Role and side', text: 'My own words' } satisfies Record<RevealKind, string>,
  mode: {
    Edit: 'Edit: the template can be changed',
    Test: 'Test: its owner can start games with it',
    Active: 'Active: anyone can start games with it',
  } satisfies Record<TemplateMode, string>,
} as const;

/** The chat room the dead share; no group may take its name. */
export const DEAD_CHAT_NAME = 'Dead Chat';
