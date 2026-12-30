// One game's page (step 5.3): the summary, the player table, the vote log,
// the posts, the time zone chart and the chat archive. Every endpoint needs a
// login, as the old pages did. The tally (GET /api/games/:id/tally) comes
// with the vote counter's port (phase 6, the jobs branch).
//
//   GET /api/threads/:thread            → ThreadGame   the game a BGG thread number belongs to: its summary
//   GET /api/games/:id                  → GameSummary
//   GET /api/games/:id/seats            → GameSeats    the player table, the guests and other posters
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
/** UTC, ISO 8601. */
const time = z.string();
/** A BGG clock time, "HH:MM" (US Central). */
const clock = z.string().regex(/^\d\d:\d\d$/);

/** A game's status. Sub-Thread marks a game's side thread, whose effective status is its main game's. */
export const GameStatus = z.enum(['Finished', 'In Progress', 'Sign-up', 'Sub-Thread', 'Unknown', 'Canceled']);
/** A game's status. */
export type GameStatus = z.infer<typeof GameStatus>;
/** A day of the week, as the game's dusk days use it. */
export const Weekday = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
/** A day of the week (mon-sun). */
export type Weekday = z.infer<typeof Weekday>;

/** A person and how many posts they made in the game's thread. */
export const PostCounted = z.object({ id, name: z.string(), posts: count });
/** A person with their post count. */
export type PostCounted = z.infer<typeof PostCounted>;

/** The answer of GET /api/games/:id: the game page's summary, as far as you may see it. */
export const GameSummary = z.object({
  id,
  number: z.number().int().nullable(),
  title: z.string(),
  status: GameStatus,
  /** A sub-thread's is its main game's. */
  effectiveStatus: GameStatus,
  /** The main game, for a sub-thread; null otherwise. */
  parent: z.object({ id, title: z.string(), threadId: id.nullable() }).nullable(),
  threadId: id.nullable(),
  phase: z.enum(['day', 'night']),
  day: count,
  startDate: time.nullable(),
  endDate: time.nullable(),
  /** The day after the game ends (or its start plus its expected length), for calendar links. */
  calendarEnd: time.nullable(),
  /** The game starts when its sign-up list is full, not on a date. */
  startsWhenFull: z.boolean(),
  speed: z.enum(['Standard', 'Fast']),
  /** Standard games: dusk and dawn as BGG clock times. */
  dusk: clock.nullable(),
  dawn: clock.nullable(),
  /** Fast games: the day and night lengths in minutes. */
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
  /** The tally and vote log show aliases, not names. */
  voteByAlias: z.boolean(),
  /** Whether seats have aliases, and who sees them: None, Private (moderators and the seat) or Public. */
  aliases: z.enum(['None', 'Private', 'Public']),
  /** The automod template running the game, or null. */
  automodId: id.nullable(),
  seats: z.object({ total: count, alive: count }),
  /** How many posts were collected from the thread. */
  posts: count,
  /** About when the collector next reads the thread (running games: In Progress, or a sub-thread of one). */
  nextScan: time.nullable(),
  /** When posts were last collected (UTC), or null. */
  lastCollected: time.nullable(),
  /** The newest collected post, for a link to it on BGG. */
  lastArticle: id.nullable(),
  /** How many chat rooms the game has. */
  chatRooms: count,
  moderators: z.array(PostCounted),
  subthreads: z.array(z.object({ id, threadId: id.nullable(), title: z.string() })),
  /** Wolfy awards the game won: the award, the year and the BGG post announcing it. */
  wolfys: z.array(z.object({ award: z.string(), year: z.number().int(), post: z.number().int() })),
  /** What you may do with the game (the perm_game answers). */
  you: z.object({
    /** You may edit the game: a moderator, or a level 1-2 admin once it is Finished. */
    canEdit: z.boolean(),
    /** You may close the abandoned game (level 1 admins, In Progress games only). */
    canClose: z.boolean(),
    /** You moderate it, or play, played or replaced in it. */
    isParticipant: z.boolean(),
    /** You play in it now. */
    isCurrentPlayer: z.boolean(),
    /** You may open the game's chat. */
    canUseChat: z.boolean(),
    /** You hold a seat now. */
    hasSeat: z.boolean(),
    /** Your seat must still confirm (Sign-up). */
    needToConfirm: z.boolean(),
    /**
     * You may keep private notes on its seats: you hold a seat now, moderate it or are
     * one of its guests (perm_can_note). The notes themselves are In Progress and Finished only.
     */
    canNote: z.boolean(),
  }),
});
/** A game page's summary. */
export type GameSummary = z.infer<typeof GameSummary>;

/**
 * The answer of GET /api/threads/:thread: the summary of the game a BGG thread
 * belongs to, so a game page has its id and its summary after one trip.
 */
export const ThreadGame = GameSummary;
/** The game a BGG thread belongs to: its summary. */
export type ThreadGame = GameSummary;

/** One person who held a seat: the original player or a replacement. */
export const SeatHolder = z.object({
  id,
  name: z.string(),
  /** 1: signed up; 2 and on: replacements, in order. */
  holderNumber: z.number().int().positive(),
  /** A replacement's day or night of taking over. */
  period: z.enum(['Day', 'Night']).nullable(),
  /** The day (or night) number they took over, for a replacement. */
  number: z.number().int().nullable(),
  /** Their posts in the game's thread. */
  posts: count,
});
/** A person who held a seat. */
export type SeatHolder = z.infer<typeof SeatHolder>;

/** A row of the game's player table: one seat, its holders and what you may see of it. */
export const GameSeat = z.object({
  seatId: id,
  /** Everyone who held the seat, the current holder last. */
  holders: z.array(SeatHolder),
  /** You hold or held this seat. */
  mine: z.boolean(),
  /** The seat's alias and its color; null when the game has none, or they are private and you may not see them. */
  alias: z.string().nullable(),
  aliasColor: z.string().nullable(),
  /**
   * The role, its type and side; null unless you may see them (the game's editors, your own seat, or after the game).
   */
  roleName: z.string().nullable(),
  roleType: z.string().nullable(),
  side: z.enum(['Good', 'Evil', 'Other']).nullable(),
  /** The moderator's Won/Lost override for this seat, or null. */
  resultOverride: z.enum(['Won', 'Lost']).nullable(),
  /** The automod role the seat was dealt, or null. */
  automodRoleId: id.nullable(),
  /** The moderator's comment (cleaned HTML); null unless you may see the game's secrets. */
  modComment: z.string().nullable(),
  /** Your own comment on this seat (cleaned HTML; "My Comments"), or null. Never anyone else's. */
  myComment: z.string().nullable(),
  /** When the seat died (Day or Night) and on which day; Alive or null while alive. */
  deathPhase: z.enum(['Alive', 'Day', 'Night']).nullable(),
  deathDay: z.number().int().nullable(),
  /** The seat is looking for a replacement. */
  needReplace: z.boolean(),
  /** The seat must still confirm (Sign-up). */
  needToConfirm: z.boolean(),
  /** The current holder's last post in the game (UTC), or null. */
  lastPostAt: time.nullable(),
  /** The missing-player warning: no post for the game's set number of hours. */
  missing: z.boolean(),
});
/** A seat on the game's player table. */
export type GameSeat = z.infer<typeof GameSeat>;

/** The answer of GET /api/games/:id/seats: the player table, the guests and the thread's other posters. */
export const GameSeats = z.object({
  seats: z.array(GameSeat),
  /**
   * The game's guests (issue #68): people its moderators let into chat rooms without a seat, such as a mentor,
   * by name, with their posts in the thread. Which rooms they're in isn't said here.
   */
  guests: z.array(PostCounted),
  /** People who posted in the thread without a seat, moderating or being a guest. */
  otherPosters: z.array(PostCounted),
});
/** A game's player table, guests and other posters. */
export type GameSeats = z.infer<typeof GameSeats>;

/** A person by id and name. */
const Named = z.object({ id, name: z.string() });
/**
 * A person in the vote log: id and the name their votes go by. The id is null when the game votes by
 * alias and the viewer may not know who is behind an alias (procedure game_vote_ids_hidden).
 */
const VoteNamed = z.object({ id: id.nullable(), name: z.string() });

/** One vote or unvote in the vote log. */
export const VoteEntry = z.object({
  id,
  type: z.enum(['vote', 'unvote']),
  /** The vote counts (false for a vote in an edited post). */
  valid: z.boolean(),
  /** The post holding it was edited on BGG (an edited post's votes don't count). */
  edited: z.boolean(),
  /** Names follow the game's vote-by-alias rule, as Cassandra's tally post. */
  voter: VoteNamed,
  /** Null when the target isn't a player (nightfall, no kill, all, unknown: see misc). */
  votee: VoteNamed.nullable(),
  /** The vote's text when it isn't for a player (nightfall, no kill, …), else null. */
  misc: z.string().nullable(),
  /** When the post was made (UTC). */
  postedAt: time,
  /** The BGG post (article) holding the vote. */
  articleId: z.number().int(),
});
/** One vote or unvote in the vote log. */
export type VoteEntry = z.infer<typeof VoteEntry>;

/** The answer of GET /api/games/:id/votes: each day's votes and who didn't vote. */
export const GameVotes = z.object({
  /** Oldest day first. */
  days: z.array(z.object({ day: z.number().int(), votes: z.array(VoteEntry), notVoting: z.array(VoteNamed) })),
});
/** A game's vote log. */
export type GameVotes = z.infer<typeof GameVotes>;

/** The query of GET /api/games/:id/posts. */
export const GamePostsQuery = z.object({
  /** all, players (all but Cassandra's and the other system account's posts), or one user's id. */
  who: z.union([z.enum(['all', 'players']), z.coerce.number().int().positive()]).default('all'),
  /** Only posts after this article id (the previous page's `next`). */
  after: z.coerce.number().int().nonnegative().optional(),
  /** How many posts, 1-100 (default 50). */
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
/** A posts query as sent (who and limit may be left out). */
export type GamePostsQuery = z.input<typeof GamePostsQuery>;

/** One post collected from the game's BGG thread. */
export const GamePost = z.object({
  articleId: z.number().int(),
  author: Named,
  /** When it was posted (UTC). */
  postedAt: time,
  /** Cleaned HTML: BGG's quotes and emoticons kept, other sites' images as links. */
  html: z.string(),
  /** How many times it was edited. */
  edits: count,
  /** Posted before Cassandra's first vote tally post in the thread. */
  pregame: z.boolean(),
});
/** A post from the game's thread. */
export type GamePost = z.infer<typeof GamePost>;

/** The answer of GET /api/games/:id/posts: one page of posts. */
export const GamePosts = z.object({
  posts: z.array(GamePost),
  /** Pass as `after` for the next page; null at the end. */
  next: z.number().int().nullable(),
});
/** One page of a game's posts. */
export type GamePosts = z.infer<typeof GamePosts>;

/** The answer of GET /api/timezones and GET /api/games/:id/timezones: the zones and who lives in each. */
export const TimezoneChart = z.object({
  /** The zones, by offset: a letter, whole hours from GMT (standard time), a description. */
  zones: z.array(z.object({ zone: z.string(), gmt: z.number().int(), description: z.string() })),
  /** Each person and their zone's letter. */
  people: z.array(z.object({ id, name: z.string(), zone: z.string() })),
});
/** The time zone chart. */
export type TimezoneChart = z.infer<typeof TimezoneChart>;

/** A chat room of the game you may read (GET /api/games/:id/chat/rooms). */
export const GameChatRoom = z.object({
  id,
  name: z.string(),
  /** You have a place in it. */
  member: z.boolean(),
  /** Once the game is Finished, or for its editors; null for members of a running game. */
  messages: count.nullable(),
  /** When its newest message was posted (UTC), or null. */
  lastMessageAt: time.nullable(),
});
/** One of a game's chat rooms. */
export type GameChatRoom = z.infer<typeof GameChatRoom>;
