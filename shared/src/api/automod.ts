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
//   GET    /api/admin/automod-games                    → AmAdminGames   level 1
//   POST   /api/admin/automod-games/:id/resume         AmAdminResume → {ok}   level 1
//   POST   /api/admin/automod-post                     AmAdminPost → AmAdminPosted   level 1
//
// Roles are named by catalog key ("werewolf"), never by number, in the
// requests, the answers and the file (shared/src/automod/catalog.ts).
//
// Starting a game (step 9): times are UTC (ISO 8601 with Z or an offset);
// dusk and dawn are BGG clock times ("16:00"), each deadline one minute
// later, as on the old site; a Fast game's day and night are in minutes.
// Without a threadId, Cassandra makes the thread (held until creating
// threads is switched on: CASSY_BGG_CREATE_THREADS).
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
import { Clock, ThreadId } from './moderation.ts';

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
  games: z.array(z.object({ id, number: z.number().int().nullable(), title: z.string(), /** Its BGG thread (its page's address); null until Cassandra has made it. */ threadId: z.number().int().nullable(), status: z.string(), winner: AmSide.nullable() })),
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

// ---- Starting a game (step 9) ----

/** GET /api/automod/start: the templates you may start a game from, by name. */
export const AmStartable = z.array(
  z.object({
    id,
    name: z.string(),
    ownerName: z.string(),
    /** The players a game of it needs. */
    players: z.number().int(),
    /** Active, or Test (yours, or any for an admin). */
    mode: AmMode,
    /** HTML. */
    description: z.string(),
  }),
);
/** The startable templates: see {@link AmStartable}. */
export type AmStartable = z.infer<typeof AmStartable>;

/** A Fast game's day or night, in minutes: up to 838 hours, the database's limit. */
const amMinutes = z.number().int().min(1).max(50_339);

/** An automod game's deadlines: Standard, dusk and dawn at BGG clock times (not the same); Fast, how long a day and a night last. */
export const AmDeadlines = z.discriminatedUnion('speed', [
  z.strictObject({ speed: z.literal('Standard'), dusk: Clock, dawn: Clock }).refine((d) => d.dusk !== d.dawn, { message: 'Dusk and dawn need different times.' }),
  z.strictObject({ speed: z.literal('Fast'), dayMinutes: amMinutes, nightMinutes: amMinutes }),
]);
/** An automod game's deadlines: see {@link AmDeadlines}. */
export type AmDeadlines = z.infer<typeof AmDeadlines>;

/** POST /api/automod/games: a new automod game from a template you may start. */
export const AmGameCreate = z
  .strictObject({
    templateId: id,
    /** The game's name; its title becomes "Auto-mod: <title>". */
    title: z
      .string()
      .transform((t) => t.trim())
      .pipe(z.string().min(1).max(189)),
    /** The BGG thread you made for it, or null: Cassandra makes one. */
    threadId: ThreadId.nullable(),
    /** The tie break: longest held vote (lhv) or longest held last vote (lhlv). */
    tieBreak: z.enum(['lhv', 'lhlv']),
    deadlines: AmDeadlines,
    /** It starts as soon as it is full; else from `start`. */
    startsWhenFull: z.boolean(),
    /** When it may start (UTC); null when it starts when full. A Standard game starts from that day. */
    start: z.iso.datetime({ offset: true }).nullable(),
    /** Deadlines may fall on Saturday and Sunday. */
    weekends: z.boolean(),
  })
  .refine((g) => g.startsWhenFull || g.start !== null, { message: 'start is required unless the game starts when full' });
/** A new automod game: see {@link AmGameCreate}. */
export type AmGameCreate = z.input<typeof AmGameCreate>;

/** POST /api/automod/games answers with the new game's id. */
export const AmGameCreated = z.object({ gameId: id });
/** The new game: see {@link AmGameCreated}. */
export type AmGameCreated = z.infer<typeof AmGameCreated>;

// ---- The admin automod page (step 9, level 1) ----

/** One line of a game's automod log. */
export const AmLogLine = z.object({
  /** When (UTC). */
  at: z.string(),
  /** The engine step (start, dawn, dusk, daykill, admin, …). */
  step: z.string(),
  message: z.string(),
});
/** A log line: see {@link AmLogLine}. */
export type AmLogLine = z.infer<typeof AmLogLine>;

/** GET /api/admin/automod-games: the automod games still going, newest first. */
export const AmAdminGames = z.array(
  z.object({
    id,
    title: z.string(),
    threadId: z.number().int().nullable(),
    status: z.string(),
    phase: z.enum(['day', 'night']),
    day: z.number().int(),
    /** Where automod is (Games.automod_state). */
    state: z.string(),
    /** The next phase change (UTC), or null. */
    deadline: z.string().nullable(),
    template: z.object({ id, name: z.string() }),
    /** The post the game waits for, or null. */
    wait: z
      .object({
        id,
        kind: z.string(),
        /** When it was asked for (UTC). */
        createdAt: z.string(),
        sentAt: z.string().nullable(),
        /** BGG refused it for good. */
        gaveUpAt: z.string().nullable(),
        /** Sent to BGG with no answer: it may or may not be in the thread. */
        unknown: z.boolean(),
        error: z.string().nullable(),
      })
      .nullable(),
    /** Stopped on that post until an admin resumes it. */
    stuck: z.boolean(),
    /** Its 20 latest log lines, newest first. */
    log: z.array(AmLogLine),
  }),
);
/** The admin's automod games: see {@link AmAdminGames}. */
export type AmAdminGames = z.infer<typeof AmAdminGames>;

/** POST /api/admin/automod-games/:id/resume: the post's BGG article id if you found it in the thread; null: post it again. */
export const AmAdminResume = z.strictObject({ postId: z.number().int().positive().max(2_147_483_647).nullable() });
/** A resume: see {@link AmAdminResume}. */
export type AmAdminResume = z.input<typeof AmAdminResume>;

/** POST /api/admin/automod-post: a message Cassandra posts in every automod game still going (BBCode). */
export const AmAdminPost = z.strictObject({ message: z.string().trim().min(1).max(10_000) });
/** An admin's message: see {@link AmAdminPost}. */
export type AmAdminPost = z.input<typeof AmAdminPost>;

/** POST /api/admin/automod-post answers with how many threads it goes to. */
export const AmAdminPosted = z.object({ games: z.number().int() });
/** The admin post's answer: see {@link AmAdminPosted}. */
export type AmAdminPosted = z.infer<typeof AmAdminPosted>;
