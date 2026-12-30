// Moderator tools, part one (step 5.5a): a game's life and settings. The
// changes need a login; who may make each one is decided in SQL (editors:
// the game's moderators, and levels 1-2 once the game is Finished; nobody
// changes a Canceled game).
//
//   POST /api/games            GameCreate     → {id}  any player: a new game in Sign-up, you moderate it
//   GET  /api/games/:id/edit                  → GameEdit  editors: everything the forms show
//   POST /api/games/:id/cancel                       moderators, level 1; Sign-up games
//   DELETE /api/games/:id                            moderators, level 1; before it starts
//   PUT  /api/games/:id/details       GameDetails    title, description, thread, player limit, complexity
//   PUT  /api/games/:id/dates         GameDates
//   PUT  /api/games/:id/deadlines     GameDeadlines
//   PUT  /api/games/:id/status        GameStatusChange
//   POST /api/games/:id/close                        level 1: an abandoned game In Progress → Finished
//   PUT  /api/games/:id/winner        GameWinner
//   PUT  /api/games/:id/moderators    GameModerators
//   PUT  /api/games/:id/guests        GameGuests     people let into chat rooms without a seat (issue #68)
//   POST /api/games/:id/subthreads    {threadId}  → {id}
//   DELETE /api/games/:id/subthreads/:sub
//   PUT  /api/games/:id/settings      GameSettings   aliases, missing-player warning, dawn chat reset
//   PUT  /api/games/:id/vote-counter  VoteCounter    moderators
//   POST /api/games/:id/vote-counter/recount        moderators; In Progress, counter on, one a minute:
//                                                    Cassandra reads the thread and posts the tally
// Every change answers {ok: true} unless it says otherwise.
//
// Times: `start` and `end` are UTC (ISO 8601 with Z or an offset); dusk and
// dawn are BGG clock times ("18:00"); a Fast game's day and night are in
// minutes. Thread ids are checked on BGG before anything is saved (a thread
// that isn't there: 400 bad_thread; BGG not answering: 502 bgg_error).
// Descriptions are HTML, cleaned on the way in (links kept).
//
// Nothing here posts to BGG directly: Cassandra's player-list post, the
// "canceled" edit and the vote counter's rules post are recorded and sent by
// the jobs service.
import { z } from 'zod';
import { GameStatus } from './game.ts';
import { Complexity } from './games.ts';

const id = z.number().int().positive();
/** A BGG thread id (a positive 32-bit integer). */
export const ThreadId = z.number().int().positive().max(2_147_483_647);
/** A time with Z or an offset (ISO 8601). */
const at = z.iso.datetime({ offset: true });
/** A BGG clock time, "HH:MM" (24-hour, US Central). */
export const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** A Fast game's day or night: up to 838 hours, the database's limit. */
const minutes = z.number().int().min(1).max(50_339);
/** A game title: trimmed, 1-200 characters. */
const title = z
  .string()
  .transform((t) => t.trim())
  .pipe(z.string().min(1).max(200));
/** A game description: HTML, cleaned on the way in; null for none. */
const description = z.string().max(65_535).nullable();
/** Days the game should take, about. */
const approxLength = z.number().int().min(1).max(999).nullable();
/** The most players (1-500), or null for no limit. */
const maxPlayers = z.number().int().min(1).max(500).nullable();

/** A game's speed: Standard (dusk and dawn at clock times) or Fast (days and nights of set minutes). */
export const Speed = z.enum(['Standard', 'Fast']);
/** A game's speed. */
export type Speed = z.infer<typeof Speed>;

/** Standard games: dusk and dawn at a BGG clock time (each may be unset). Fast games: how long a day and a night last. */
export const GameDeadlines = z.discriminatedUnion('speed', [
  z.strictObject({ speed: z.literal('Standard'), dusk: Clock.nullable(), dawn: Clock.nullable() }),
  z.strictObject({ speed: z.literal('Fast'), dayMinutes: minutes, nightMinutes: minutes }),
]);
/** A game's deadlines: dusk and dawn, or day and night lengths. */
export type GameDeadlines = z.infer<typeof GameDeadlines>;

/** A new game in Sign-up. `start` is required unless it starts when full (then it is today). */
export const GameCreate = z
  .strictObject({
    title,
    threadId: ThreadId,
    description,
    startsWhenFull: z.boolean(),
    start: at.nullable(),
    approxLength,
    maxPlayers,
    complexity: Complexity,
    deadlines: GameDeadlines,
  })
  .refine((g) => g.startsWhenFull || g.start !== null, { message: 'start is required unless the game starts when full' });
/** The body of POST /api/games, as sent. */
export type GameCreate = z.input<typeof GameCreate>;

/** The body of PUT /api/games/:id/details: only the fields sent are changed; at least one. */
export const GameDetails = z
  .strictObject({
    title: title.optional(),
    description: description.optional(),
    threadId: ThreadId.optional(),
    maxPlayers: maxPlayers.optional(),
    complexity: Complexity.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'send at least one field' });
/** Game details to change, as sent. */
export type GameDetails = z.input<typeof GameDetails>;

/** The body of PUT /api/games/:id/dates: the start and end (UTC; null to clear) and whether it starts when full (then `start` is ignored: the game keeps the day it became one). */
export const GameDates = z.strictObject({ start: at.nullable(), end: at.nullable(), startsWhenFull: z.boolean() });
/** A game's dates, as sent. */
export type GameDates = z.input<typeof GameDates>;

/**
 * The body of PUT /api/games/:id/status: the new status, phase and day.
 *
 * @remarks The moves allowed: Sign-up → In Progress → Finished, Finished → In Progress (a correction), or the same status with a new phase and day.
 */
export const GameStatusChange = z.strictObject({
  status: z.enum(['Sign-up', 'In Progress', 'Finished']),
  phase: z.enum(['day', 'night']),
  day: z.number().int().min(-1).max(999),
});
/** A status change, as sent. */
export type GameStatusChange = z.input<typeof GameStatusChange>;

/** The body of PUT /api/games/:id/winner: the winning side, or null for none yet. */
export const GameWinner = z.strictObject({ winner: z.enum(['Evil', 'Good', 'Other']).nullable() });
/** A game's winner, as sent. */
export type GameWinner = z.input<typeof GameWinner>;

/**
 * The body of PUT /api/games/:id/moderators: every moderator's user id (1-20).
 *
 * @remarks
 * Someone taken off the list is recorded as a former moderator: they can't become the game's
 * guest (409 bad_guest) or player (409 moderator_cant_join) unless they are named again.
 */
export const GameModerators = z.strictObject({ userIds: z.array(id).min(1).max(20) });
/** A game's moderators, as sent. */
export type GameModerators = z.input<typeof GameModerators>;

/**
 * The body of PUT /api/games/:id/guests: every guest's user id (0-20; empty: no guests).
 *
 * @remarks
 * A guest is someone the moderators let into chat rooms without a seat, such as a mentor
 * (issue #68). The game's moderators, its former moderators and its players can't be guests
 * (409 bad_guest). Someone taken off the list leaves every room of the game; their messages stay,
 * under the alias they had.
 */
export const GameGuests = z.strictObject({ userIds: z.array(id).max(20) });
/** A game's guests, as sent. */
export type GameGuests = z.input<typeof GameGuests>;

/** The body of POST /api/games/:id/subthreads: the side thread's BGG id. */
export const SubthreadAdd = z.strictObject({ threadId: ThreadId });
/** A sub-thread to add. */
export type SubthreadAdd = z.input<typeof SubthreadAdd>;

/** Who sees the players' aliases: nobody (None), the game's people (Private) or everyone (Public). */
export const AliasDisplay = z.enum(['None', 'Private', 'Public']);

/** The body of PUT /api/games/:id/settings: aliases, the missing-player warning and the dawn chat reset. */
export const GameSettings = z.strictObject({
  /** Who sees the players' aliases: nobody, the game's people (Private), or everyone (Public). */
  aliasDisplay: AliasDisplay,
  /** The tally and vote log show aliases, not names. */
  voteByAlias: z.boolean(),
  /** Physics shows seats by alias, not by name. */
  physByAlias: z.boolean(),
  /** Warn the moderators when a player hasn't posted in this many hours; null: off. */
  missingHours: z.number().int().min(1).max(9_999).nullable(),
  /** At dawn, reset every chat room's post limits and unlock them (not Secure ones). */
  dawnChatReset: z.boolean(),
});
/** A game's settings, as sent. */
export type GameSettings = z.input<typeof GameSettings>;

/**
 * The body of PUT /api/games/:id/vote-counter (moderators): Cassandra's vote counter, off ('No') or on with a tie-breaker (lhv: longest-held vote; lhlv: longest-held last vote).
 */
export const VoteCounter = z.strictObject({
  mode: z.enum(['No', 'lhv', 'lhlv']),
  /** Votes for nightfall count. */
  nightfall: z.boolean(),
  /** Votes for no kill count. */
  noKill: z.boolean(),
});
/** The vote counter's settings, as sent. */
export type VoteCounter = z.input<typeof VoteCounter>;

/** Everything the edit forms show, for the game's editors. */
export const GameEdit = z.object({
  id,
  title: z.string(),
  status: GameStatus,
  parentId: id.nullable(),
  threadId: id.nullable(),
  phase: z.enum(['day', 'night']),
  day: z.number().int(),
  /** The start and end (UTC, ISO 8601), or null. */
  start: z.string().nullable(),
  end: z.string().nullable(),
  startsWhenFull: z.boolean(),
  /** About how many days the game should take, or null. */
  approxLength: z.number().int().nullable(),
  maxPlayers: z.number().int().nullable(),
  complexity: Complexity,
  /** Cleaned HTML, as shown. */
  description: z.string().nullable(),
  speed: Speed,
  dusk: Clock.nullable(),
  dawn: Clock.nullable(),
  dayMinutes: z.number().int().nullable(),
  nightMinutes: z.number().int().nullable(),
  winner: z.enum(['Evil', 'Good', 'Other']).nullable(),
  settings: z.object({
    aliasDisplay: AliasDisplay,
    voteByAlias: z.boolean(),
    physByAlias: z.boolean(),
    missingHours: z.number().int().nullable(),
    dawnChatReset: z.boolean(),
  }),
  voteCounter: z.object({ mode: z.enum(['No', 'lhv', 'lhlv']), nightfall: z.boolean(), noKill: z.boolean() }),
  moderators: z.array(z.object({ id, name: z.string() })),
  /** What you may do here: everything an editor may, and the moderators-only tools. */
  you: z.object({ isModerator: z.boolean(), canClose: z.boolean() }),
});
/** Everything the edit forms show. */
export type GameEdit = z.infer<typeof GameEdit>;

/** The answer of a request that creates something: the new row's id. */
export const NewId = z.object({ id });
/** A new row's id. */
export type NewId = z.infer<typeof NewId>;
