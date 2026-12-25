// Automod templates and games (docs/rebuild/automod-plan.md, section 3).
// Anyone logged in may read templates, make, copy and import them; their
// owner or a level 1 admin changes them, in Edit mode only.
//
//   GET    /api/automod/templates                      → AmTemplateList
//   GET    /api/automod/templates/:id                  → AmTemplate
//   POST   /api/automod/templates                      AmTemplateCreate → {id}
//   PUT    /api/automod/templates/:id/info             AmTemplateInfoInput → {ok}
//   PUT    /api/automod/templates/:id/ruleset          AmRulesetInput → {ok}
//   POST   /api/automod/templates/:id/roles            AmRole → {id}
//   PUT    /api/automod/templates/:id/roles/:role      AmRole → {id}   replaces the role
//   DELETE /api/automod/templates/:id/roles/:role      → {ok}   409 role_in_use if a game's seat had it
//   POST   /api/automod/templates/:id/roles/:role/copy → {id}   the owner only
//   PUT    /api/automod/templates/:id/mode             AmModeInput → {ok}
//   POST   /api/automod/templates/:id/copy             → {id}   a copy, yours, in Edit
//   DELETE /api/automod/templates/:id                  → {ok}
//   GET    /api/automod/templates/:id/export           → AmTemplateDocument (a JSON file)
//   POST   /api/automod/templates/import               AmTemplateDocument → {id}
//   GET    /api/automod/start                          → AmStartable
//   POST   /api/automod/games                          AmGameCreate → {gameId}
//   GET    /api/admin/automod-games                    → AmAdminGames
//   POST   /api/admin/automod-games/:id/resume         → {ok}
//   POST   /api/admin/automod-post                     AmAdminPost → {ok}
//
// Roles are named by catalog key ("werewolf"), never by number, in the
// requests, the answers and the file (shared/src/automod/catalog.ts).
// The shapes for starting a game and the admin page come with step 9.
import { z } from 'zod';
import {
  ACTIONS,
  ATTRIBUTES,
  PRIEST_TYPES,
  ROLE_KEYS,
  SIDES,
  TARGETS,
  TEMPLATE_MODES,
} from '../automod/catalog.ts';

const id = z.number().int().positive();
const html = z.string().max(65_535);

/** A role's catalog key ("werewolf", "seer", …). */
export const AmRoleKey = z.enum(ROLE_KEYS);
/** A role's side: Good, Evil or Other. */
export const AmSide = z.enum(SIDES);
/** Whom a role's action may target: none, alive, dead or all. */
export const AmTargets = z.enum(TARGETS);
/** A role's night action: Kill, View, Guard, Protect or Block. */
export const AmAction = z.enum(ACTIONS);
/** A role's attribute: Brutal, Tough, Tinker or White Hat. */
export const AmAttribute = z.enum(ATTRIBUTES);
/** What a template's priest learns, and when. */
export const AmPriestType = z.enum(PRIEST_TYPES);
/** A template's mode: Edit, Test or Active. */
export const AmMode = z.enum(TEMPLATE_MODES);

/** The most player sets a template may have. */
export const AM_MAX_SETS = 10;
/** The most players an automod game may have. */
export const AM_MAX_PLAYERS = 50;
/** The most roles a template may have. */
export const AM_MAX_ROLES = 100;
/** The longest group name (it names a chat room). */
export const AM_MAX_GROUP = 50;
/** The longest rule set. */
export const AM_MAX_RULESET = 100_000;

/** A list of roles, each once. */
const roleList = z
  .array(AmRoleKey)
  .max(ROLE_KEYS.length)
  .refine((l) => new Set(l).size === l.length, { message: 'Each role once.' });

/** A role's Night 0 view: none, chosen by the player, or random. */
export const AmN0View = z.discriminatedUnion('kind', [
  /** No Night 0 view. */
  z.strictObject({ kind: z.literal('none') }),
  /** An ordinary View order on Night 0 (templates without random N0 views). */
  z.strictObject({ kind: z.literal('user_choice') }),
  /** A random player, not of these roles nor a Tinker (templates with random N0 views). */
  z.strictObject({ kind: z.literal('random'), exclude: roleList }),
]);
/** A role's Night 0 view: see {@link AmN0View}. */
export type AmN0View = z.infer<typeof AmN0View>;

/** What a view tells the viewer. */
export const AmViewShow = z.discriminatedUnion('kind', [
  /** The target's role (a miss: "can not determine"). */
  z.strictObject({ kind: z.literal('role') }),
  /** The target's side (a miss: "can not determine"). */
  z.strictObject({ kind: z.literal('side') }),
  /** "X is a <role>" or "X is not a <role>". */
  z.strictObject({ kind: z.literal('named'), role: AmRoleKey }),
  /** "X is <text>" or "X is not <text>". */
  z.strictObject({ kind: z.literal('text'), text: z.string().trim().min(1).max(100) }),
]);
/** What a view tells the viewer: see {@link AmViewShow}. */
export type AmViewShow = z.infer<typeof AmViewShow>;

/** A role's view: which roles it hits, and what it tells. */
export const AmView = z.strictObject({
  /** The roles a view hits, or "all". */
  hits: z.union([z.literal('all'), roleList.refine((l) => l.length > 0, { message: 'A view hits at least one role.' })]),
  /** What the viewer is told. */
  show: AmViewShow,
});
/** A role's view: see {@link AmView}. */
export type AmView = z.infer<typeof AmView>;

/** What the thread is told when a player of the role dies. */
export const AmReveal = z.discriminatedUnion('kind', [
  /** Nothing, the role, the side, or both. */
  z.strictObject({ kind: z.enum(['none', 'role', 'side', 'both']) }),
  /** "X was <text>". */
  z.strictObject({ kind: z.literal('text'), text: z.string().trim().min(1).max(50) }),
]);
/** What the thread is told at a death: see {@link AmReveal}. */
export type AmReveal = z.infer<typeof AmReveal>;

/** A template role: the request, the file and (with its id) the answer. */
export const AmRole = z.strictObject({
  role: AmRoleKey,
  side: AmSide,
  /** Who its action may target. */
  targets: AmTargets,
  action: AmAction.nullable(),
  /** Its order group and chat room, shared with the roles of the same group. */
  group: z.string().trim().min(1).max(AM_MAX_GROUP).nullable(),
  /** Told at the start who holds these roles. */
  n0Knows: roleList,
  n0View: AmN0View,
  /** null: no view. */
  view: AmView.nullable(),
  /** What the thread is told at its death, when the template reveals. */
  revealAs: AmReveal,
  attribute: AmAttribute.nullable(),
  /** The player isn't told of the attribute. */
  attributeHidden: z.boolean(),
  /** Counts with the wolves for parity. */
  parity: z.boolean(),
  /** Takes over the role of a dead player of these roles. */
  promoteOnDeathOf: roleList,
  /** A promoted player keeps their own parity count. */
  keepParityOnPromotion: z.boolean(),
  /** The player set (1, 2, …) it is drawn from. */
  set: z.number().int().min(1).max(AM_MAX_SETS),
});
/** A template role: see {@link AmRole}. */
export type AmRole = z.infer<typeof AmRole>;

/** A template's settings, field by field. */
const infoFields = {
  /** 1-80 characters. */
  name: z.string().trim().min(1).max(80),
  /** HTML, cleaned on the server. */
  description: html,
  /** The players the template is for (0-50). */
  players: z.number().int().min(0).max(AM_MAX_PLAYERS),
  /** How many roles are drawn from each player set; they add up to players. */
  playerSets: z.array(z.number().int().min(0).max(AM_MAX_PLAYERS)).min(1).max(AM_MAX_SETS),
  /** Deaths reveal the role (else only White Hats, and while a passive priest lives). */
  roleReveal: z.boolean(),
  /** Random Night 0 views, and the game opens at Day 1. */
  randomN0: z.boolean(),
  priest: AmPriestType,
  /** A random villager becomes a Tinker at the start. */
  randomTinker: z.boolean(),
  /** A random villager becomes a White Hat at the start. */
  randomWhiteHat: z.boolean(),
};

/** A template's settings, whole. */
export const AmTemplateInfo = z.strictObject(infoFields);
/** A template's settings, whole: see {@link AmTemplateInfo}. */
export type AmTemplateInfo = z.infer<typeof AmTemplateInfo>;

/** PUT /api/automod/templates/:id/info: any of the settings; only those given change. */
export const AmTemplateInfoInput = AmTemplateInfo.partial();
/** The settings to change: see {@link AmTemplateInfoInput}. */
export type AmTemplateInfoInput = z.input<typeof AmTemplateInfoInput>;

/** A new template: a name, and any other info (the rest takes its default). */
export const AmTemplateCreate = AmTemplateInfo.partial().required({ name: true });
/** A new template: see {@link AmTemplateCreate}. */
export type AmTemplateCreate = z.input<typeof AmTemplateCreate>;

/** PUT /api/automod/templates/:id/ruleset: the rule set's BBCode (empty clears it). */
export const AmRulesetInput = z.strictObject({ ruleset: z.string().max(AM_MAX_RULESET) });
/** A new rule set: see {@link AmRulesetInput}. */
export type AmRulesetInput = z.input<typeof AmRulesetInput>;

/** PUT /api/automod/templates/:id/mode: the mode to move to. */
export const AmModeInput = z.strictObject({ mode: AmMode });
/** A mode move: see {@link AmModeInput}. */
export type AmModeInput = z.input<typeof AmModeInput>;

// ---- The JSON file (export and import) ----

/** A template's JSON file (export and import): its settings, rule set and roles. */
export const AmTemplateDocument = z.strictObject({
  format: z.literal('cassandra-automod-template'),
  version: z.literal(1),
  ...infoFields,
  ruleset: z.string().max(AM_MAX_RULESET),
  roles: z.array(AmRole).max(AM_MAX_ROLES),
});
/** A template's JSON file: see {@link AmTemplateDocument}. */
export type AmTemplateDocument = z.infer<typeof AmTemplateDocument>;

/** The largest file the import takes. */
export const AM_IMPORT_MAX_BYTES = 1_048_576;

// ---- Answers ----

/** GET /api/automod/templates: every template, by id. */
export const AmTemplateList = z.array(
  z.object({
    id,
    name: z.string(),
    ownerId: id,
    ownerName: z.string(),
    players: z.number().int(),
    mode: AmMode,
    /** Games played with it. */
    games: z.number().int(),
  }),
);
/** The templates list: see {@link AmTemplateList}. */
export type AmTemplateList = z.infer<typeof AmTemplateList>;

/** GET /api/automod/templates/:id: one template whole, its games, and what you may do. */
export const AmTemplate = z.object({
  id,
  ownerId: id,
  ownerName: z.string(),
  ...infoFields,
  name: z.string(),
  ruleset: z.string(),
  mode: AmMode,
  roles: z.array(AmRole.extend({ id, /** A game's seat had it: it can't be deleted. */ usedByGames: z.boolean() })),
  /** The games made from it, newest first. */
  games: z.array(z.object({ id, number: z.number().int().nullable(), title: z.string(), status: z.string(), winner: AmSide.nullable() })),
  /** What you may do. */
  can: z.object({
    /** Change its settings, rule set and roles. */
    edit: z.boolean(),
    /** Copy its roles (the owner, in Edit mode). */
    copyRoles: z.boolean(),
    /** Delete it (in Edit mode, with no games). */
    delete: z.boolean(),
    /** The modes you may move it to now. */
    modes: z.array(AmMode),
    /** Start a game with it. */
    start: z.boolean(),
  }),
});
/** One template whole: see {@link AmTemplate}. */
export type AmTemplate = z.infer<typeof AmTemplate>;
