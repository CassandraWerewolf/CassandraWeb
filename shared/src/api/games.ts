// The front page, game lists, sign-ups, my games, active players and search
// (step 5.2).
//
//   GET /api/front                 → Front           public: the six panels (the game counts moved to
//                                                    GET /api/stats, Todd 2026-12-24)
//   GET /api/front/markers         → FrontMarker[]   login: your markers on its games
//   GET /api/games?type=           GameListType → GameListItem[]   login
//   GET /api/signups               → Signup[]        login: every game in Sign-up
//   GET /api/games/mine            → MyGame[]        login: running games where you hold a living seat
//   GET /api/me/games              → ModeratedGame[] login: games you moderate that haven't started
//   GET /api/active                → ActivePeople    public
//   GET /api/search/players?q=     → PlayerHit[]     public, at most 60 a minute
//   GET /api/search/games?q=       → GameHit[]       public, at most 60 a minute
//
// Times: dates are UTC (ISO 8601). Standard games' dusk and dawn are BGG
// clock times ("18:00", US Central), as the front page shows them; Fast
// games' day and night lengths are minutes.
import { z } from 'zod';
import { CardTally } from './tally.ts';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const time = z.string();
/** A BGG clock time, "HH:MM" (US Central). */
const clock = z.string().regex(/^\d\d:\d\d$/);

/** A game's complexity, as its moderator set it: Newbie, Low, Medium, High, Extreme or Kima. */
export const Complexity = z.enum(['Newbie', 'Low', 'Medium', 'High', 'Extreme', 'Kima']);
/** A game's complexity level. */
export type Complexity = z.infer<typeof Complexity>;

/** A person by id and name (a player or a moderator). */
export const Person = z.object({ id, name: z.string() });
/** A person by id and name. */
export type Person = z.infer<typeof Person>;

/** The game counts: each links to its game list (GET /api/games?type=). Shown on the Fun Stats page. */
export const FrontCounts = z.object({ all: count, evil: count, good: count, other: count, inProgress: count });
/** The game counts: all, Evil wins, Good wins, other wins and in progress. */
export type FrontCounts = z.infer<typeof FrontCounts>;

/** A running or recently ended game. */
export const FrontGame = z.object({
  id,
  /** The game's number; null when it has none. */
  number: z.number().int().nullable(),
  /** The BGG thread id; null before the thread exists. */
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  phase: z.enum(['day', 'night']),
  day: count,
  /** Standard games: dusk and dawn as BGG clock times. */
  dusk: clock.nullable(),
  dawn: clock.nullable(),
  /** Fast games: the day and night lengths. */
  dayMinutes: count.nullable(),
  nightMinutes: count.nullable(),
  moderators: z.array(Person),
  /** The side that won; null until the game has ended with a winner. */
  winner: z.enum(['Good', 'Evil', 'Other']).nullable(),
});
/** A running or recently ended game on the front page. */
export type FrontGame = z.infer<typeof FrontGame>;

/** A game in Sign-up on the front page. */
export const FrontSignup = z.object({
  id,
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  /** Starts when full: no start date is shown. */
  whenFull: z.boolean(),
  /** The planned start (UTC, ISO 8601); null when it starts when full or has no date. */
  startDate: time.nullable(),
  dusk: clock.nullable(),
  dawn: clock.nullable(),
  dayMinutes: count.nullable(),
  nightMinutes: count.nullable(),
  /** The game is run by automod. */
  automod: z.boolean(),
  /** How many have signed up. */
  players: count,
  maxPlayers: z.number().int().nullable(),
  moderators: z.array(Person),
});
/** A game in Sign-up on the front page. */
export type FrontSignup = z.infer<typeof FrontSignup>;

/** The answer of GET /api/front: the front page's six panels. */
export const Front = z.object({
  inProgressFast: z.array(FrontGame),
  inProgressStandard: z.array(FrontGame),
  /** The 10 most recently ended. */
  recentlyEnded: z.array(FrontGame),
  signupFast: z.array(FrontSignup),
  signupStandard: z.array(FrontSignup),
  /** Standard games that start when full: not yet full first, then fewest needed. */
  signupWhenFull: z.array(FrontSignup),
});
/** The front page's six panels. */
export type Front = z.infer<typeof Front>;

/** Your markers on one front page game (GET /api/front/markers). */
export const FrontMarker = z.object({
  gameId: id,
  /** You play, played or moderate it (and it hasn't ended, or is one of your 10 latest). */
  signedUp: z.boolean(),
  /** Unread chat in one of your rooms of it. */
  newChat: z.boolean(),
  /** The game is looking for a replacement player. */
  needsReplacement: z.boolean(),
  /**
   * One of the 10 most recently ended: how your seat did (Won, Lost, Other or
   * Unknown), or Mod when you moderated it; null otherwise.
   */
  result: z.enum(['Won', 'Lost', 'Other', 'Unknown', 'Mod']).nullable(),
});
/** Your markers on a front page game. */
export type FrontMarker = z.infer<typeof FrontMarker>;

/** The game lists GET /api/games?type= can show. */
export const GAME_LIST_TYPES = ['all', 'evil', 'good', 'other', 'in_progress', 'missing_info'] as const;
/** The query of GET /api/games: which list (default all). */
export const GameListQuery = z.object({ type: z.enum(GAME_LIST_TYPES).default('all') });
/** A game list's name: all, evil, good, other, in_progress or missing_info. */
export type GameListType = (typeof GAME_LIST_TYPES)[number];

/** A game on a game list (GET /api/games). */
export const GameListItem = z.object({
  id,
  number: z.number().int().nullable(),
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  /** The game's status (Finished, In Progress, …). */
  status: z.string(),
  phase: z.enum(['day', 'night']),
  day: count,
  /** The winning side; null when not known or not over. */
  winner: z.enum(['Evil', 'Good', 'Other']).nullable(),
  moderators: z.array(Person),
});
/** A game on a game list. */
export type GameListItem = z.infer<typeof GameListItem>;

/** A game in Sign-up (GET /api/signups), with what the sign-up list shows. */
export const Signup = z.object({
  id,
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  moderators: z.array(Person),
  /** How many have signed up. */
  signed: count,
  maxPlayers: z.number().int().nullable(),
  /** The planned start (UTC, ISO 8601), or null. */
  startDate: time.nullable(),
  whenFull: z.boolean(),
  /** When it filled up (starts-when-full games). */
  fullSince: time.nullable(),
  /** You hold a seat in it. */
  iAmIn: z.boolean(),
  automod: z.boolean(),
  speed: z.enum(['Standard', 'Fast']),
  /** Standard games: the first dusk and dawn, exact times. */
  dusk: time.nullable(),
  dawn: time.nullable(),
  /** Fast games: the day and night lengths. */
  dayMinutes: count.nullable(),
  nightMinutes: count.nullable(),
  /** Why it is stale ('date', 'full', 'open'), or null. */
  staleReason: z.enum(['date', 'full', 'open']).nullable(),
});
/** A game in Sign-up. */
export type Signup = z.infer<typeof Signup>;

/** Your order state in a game, for its My Games card. */
export const MyGameOrders = z.object({
  /** How many actions your seat has. */
  actionCount: count,
  /** How many of your actions have an order in today. */
  orderCount: count,
  /** Your orders are locked for today. */
  locked: z.boolean(),
  /** Your seat is alive. */
  alive: z.boolean(),
});

/** A running game where you hold a living seat (GET /api/games/mine), as its My Games card shows it. */
export const MyGame = z.object({
  id,
  /** A sub-thread's: its main game's. */
  number: z.number().int().nullable(),
  title: z.string(),
  /** A sub-thread's main game. */
  parentTitle: z.string().nullable(),
  threadId: id.nullable(),
  moderators: z.array(Person),
  phase: z.enum(['day', 'night']),
  day: count,
  /** When the current phase is due to end; null when the game has no times. */
  nextDeadline: time.nullable(),
  /** The vote counter: No (none), or the tie-breaker it uses (lhv, lhlv). */
  autoVt: z.enum(['No', 'lhv', 'lhlv']),
  /** Your order state; null when you have no actions in it. */
  orders: MyGameOrders.nullable(),
  /** The current day's tally (Games.day; at night, the day just ended); null before Day 1 or with no vote counter. */
  tally: CardTally.nullable(),
});
/** A running game you play in, for its My Games card. */
export type MyGame = z.infer<typeof MyGame>;

/** A game you moderate that hasn't started (GET /api/me/games). */
export const ModeratedGame = z.object({
  id,
  threadId: id.nullable(),
  title: z.string(),
  status: z.enum(['Sign-up', 'Unknown']),
  /** The planned start (UTC, ISO 8601), or null. */
  startDate: time.nullable(),
});
/** A game you moderate that hasn't started. */
export type ModeratedGame = z.infer<typeof ModeratedGame>;

/** The answer of GET /api/active: the people playing or moderating running games. */
export const ActivePeople = z.object({ players: z.array(Person), moderators: z.array(Person) });
/** The active players and moderators. */
export type ActivePeople = z.infer<typeof ActivePeople>;

/**
 * The query of GET /api/search/games: text found anywhere in the title, or a game's number (1-100 characters; spaces around it don't matter).
 */
export const SearchQuery = z.object({ q: z.string().trim().min(1).max(100) });
/**
 * The query of GET /api/search/players: the start of a name (at most 100 characters). Leading spaces are dropped in SQL; other spaces count, since names hold them.
 */
export const PlayerSearchQuery = z.object({ q: z.string().max(100).refine((q) => q.trim() !== '') });

/** A player found by GET /api/search/players. */
export const PlayerHit = Person;
/** A player found by name search. */
export type PlayerHit = Person;

/** A game found by GET /api/search/games. */
export const GameHit = z.object({
  id,
  number: z.number().int().nullable(),
  title: z.string(),
  threadId: id.nullable(),
  status: z.string(),
});
/** A game found by title search. */
export type GameHit = z.infer<typeof GameHit>;
