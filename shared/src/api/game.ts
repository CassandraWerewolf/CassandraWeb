// One game's page (step 5.3): the summary, the player table, the vote log,
// the posts, the time zone chart and the chat archive. Every endpoint needs a
// login, as the old pages did. The tally (GET /api/games/:id/tally) comes
// with the vote counter's port (phase 6, the jobs branch).
//
//   GET /api/threads/:thread            → ThreadGame   the game a BGG thread number belongs to
//   GET /api/games/:id                  → GameSummary
//   GET /api/games/:id/seats            → GameSeats    the player table and other posters
//   GET /api/games/:id/votes            → GameVotes    the vote log (VoteViewer reads it too)
//   GET /api/games/:id/posts?who=&after=&limit=  GamePostsQuery → GamePosts
//   GET /api/games/:id/timezones        → TimezoneChart  the game's people
//   GET /api/timezones                  → TimezoneChart  everyone with a zone
//   GET /api/games/:id/chat/rooms       → GameChatRoom[] the rooms you may read
//
// What only some people see (roles, aliases, the moderator's comments, the
// winner) is decided in SQL; a field you may not see is null. Times are UTC
// (ISO 8601); Standard games' dusk and dawn are BGG clock times ("18:00").
// Descriptions, comments and posts are cleaned HTML: show them with the
// safe renderer, never as raw HTML from anywhere else.
import { z } from 'zod';
import { Complexity } from './games.ts';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const time = z.string();
const clock = z.string().regex(/^\d\d:\d\d$/);

export const GameStatus = z.enum(['Finished', 'In Progress', 'Sign-up', 'Scheduled', 'Sub-Thread', 'Unknown', 'Canceled']);
export type GameStatus = z.infer<typeof GameStatus>;
export const Weekday = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export type Weekday = z.infer<typeof Weekday>;

export const ThreadGame = z.object({ id });
export type ThreadGame = z.infer<typeof ThreadGame>;

export const PostCounted = z.object({ id, name: z.string(), posts: count });
export type PostCounted = z.infer<typeof PostCounted>;

export const GameSummary = z.object({
  id,
  number: z.number().int().nullable(),
  title: z.string(),
  status: GameStatus,
  /** A sub-thread's is its main game's. */
  effectiveStatus: GameStatus,
  parent: z.object({ id, title: z.string(), threadId: id.nullable() }).nullable(),
  threadId: id.nullable(),
  phase: z.enum(['day', 'night']),
  day: count,
  startDate: time.nullable(),
  endDate: time.nullable(),
  /** The day after the game ends (or its start plus its expected length), for calendar links. */
  calendarEnd: time.nullable(),
  startsWhenFull: z.boolean(),
  speed: z.enum(['Standard', 'Fast']),
  dusk: clock.nullable(),
  dawn: clock.nullable(),
  dayMinutes: count.nullable(),
  nightMinutes: count.nullable(),
  /** The days the game has a dusk (Auto_dusk); null when it doesn't say. */
  gameDays: z.array(Weekday).nullable(),
  maxPlayers: count.nullable(),
  complex: Complexity,
  /** Cleaned HTML (links allowed). */
  description: z.string().nullable(),
  /** Once the game is Finished, or for its editors. */
  winner: z.enum(['Evil', 'Good', 'Other']).nullable(),
  autoVt: z.enum(['No', 'lhv', 'lhlv']),
  voteByAlias: z.boolean(),
  aliases: z.enum(['None', 'Private', 'Public']),
  automodId: id.nullable(),
  seats: z.object({ total: count, alive: count }),
  posts: count,
  /** About when the collector next reads the thread (running games: In Progress, or a sub-thread of one). */
  nextScan: time.nullable(),
  lastCollected: time.nullable(),
  /** The newest collected post, for a link to it on BGG. */
  lastArticle: id.nullable(),
  chatRooms: count,
  moderators: z.array(PostCounted),
  subthreads: z.array(z.object({ id, threadId: id.nullable(), title: z.string() })),
  wolfys: z.array(z.object({ award: z.string(), year: z.number().int(), post: z.number().int() })),
  you: z.object({
    canEdit: z.boolean(),
    canClose: z.boolean(),
    isParticipant: z.boolean(),
    isCurrentPlayer: z.boolean(),
    canUseChat: z.boolean(),
    /** You hold a seat now. */
    hasSeat: z.boolean(),
    /** Your seat must still confirm (Sign-up). */
    needToConfirm: z.boolean(),
  }),
});
export type GameSummary = z.infer<typeof GameSummary>;

export const SeatHolder = z.object({
  id,
  name: z.string(),
  /** 1: signed up; 2 and on: replacements, in order. */
  holderNumber: z.number().int().positive(),
  /** A replacement's day or night of taking over. */
  period: z.enum(['Day', 'Night']).nullable(),
  number: z.number().int().nullable(),
  posts: count,
});
export type SeatHolder = z.infer<typeof SeatHolder>;

export const GameSeat = z.object({
  seatId: id,
  /** Everyone who held the seat, the current holder last. */
  holders: z.array(SeatHolder),
  /** You hold or held this seat. */
  mine: z.boolean(),
  alias: z.string().nullable(),
  aliasColor: z.string().nullable(),
  roleName: z.string().nullable(),
  roleType: z.string().nullable(),
  side: z.enum(['Good', 'Evil', 'Other']).nullable(),
  resultOverride: z.enum(['Won', 'Lost']).nullable(),
  automodRoleId: id.nullable(),
  /** Cleaned HTML. */
  modComment: z.string().nullable(),
  deathPhase: z.enum(['Alive', 'Day', 'Night']).nullable(),
  deathDay: z.number().int().nullable(),
  needReplace: z.boolean(),
  needToConfirm: z.boolean(),
  lastPostAt: time.nullable(),
  /** The missing-player warning: no post for the game's set number of hours. */
  missing: z.boolean(),
});
export type GameSeat = z.infer<typeof GameSeat>;

export const GameSeats = z.object({
  seats: z.array(GameSeat),
  /** People who posted in the thread without a seat or moderating. */
  otherPosters: z.array(PostCounted),
});
export type GameSeats = z.infer<typeof GameSeats>;

const Named = z.object({ id, name: z.string() });

export const VoteEntry = z.object({
  id,
  type: z.enum(['vote', 'unvote']),
  valid: z.boolean(),
  edited: z.boolean(),
  /** Names follow the game's vote-by-alias rule, as Cassandra's tally post. */
  voter: Named,
  /** Null when the target isn't a player (nightfall, no kill, all, unknown: see misc). */
  votee: Named.nullable(),
  misc: z.string().nullable(),
  postedAt: time,
  articleId: z.number().int(),
});
export type VoteEntry = z.infer<typeof VoteEntry>;

export const GameVotes = z.object({
  /** Oldest day first. */
  days: z.array(z.object({ day: z.number().int(), votes: z.array(VoteEntry), notVoting: z.array(Named) })),
});
export type GameVotes = z.infer<typeof GameVotes>;

/** who: all, players (all but Cassandra's and the other system account's posts), or a user id. */
export const GamePostsQuery = z.object({
  who: z.union([z.enum(['all', 'players']), z.coerce.number().int().positive()]).default('all'),
  after: z.coerce.number().int().nonnegative().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type GamePostsQuery = z.input<typeof GamePostsQuery>;

export const GamePost = z.object({
  articleId: z.number().int(),
  author: Named,
  postedAt: time,
  /** Cleaned HTML: BGG's quotes and emoticons kept, other sites' images as links. */
  html: z.string(),
  edits: count,
  /** Posted before Cassandra's first vote tally post in the thread. */
  pregame: z.boolean(),
});
export type GamePost = z.infer<typeof GamePost>;

export const GamePosts = z.object({
  posts: z.array(GamePost),
  /** Pass as `after` for the next page; null at the end. */
  next: z.number().int().nullable(),
});
export type GamePosts = z.infer<typeof GamePosts>;

export const TimezoneChart = z.object({
  /** The zones, by offset: a letter, whole hours from GMT (standard time), a description. */
  zones: z.array(z.object({ zone: z.string(), gmt: z.number().int(), description: z.string() })),
  people: z.array(z.object({ id, name: z.string(), zone: z.string() })),
});
export type TimezoneChart = z.infer<typeof TimezoneChart>;

export const GameChatRoom = z.object({
  id,
  name: z.string(),
  /** You have a place in it. */
  member: z.boolean(),
  /** Once the game is Finished, or for its editors; null for members of a running game. */
  messages: count.nullable(),
  lastMessageAt: time.nullable(),
});
export type GameChatRoom = z.infer<typeof GameChatRoom>;
