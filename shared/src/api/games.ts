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
/** A BGG clock time, "HH:MM". */
const clock = z.string().regex(/^\d\d:\d\d$/);

export const Complexity = z.enum(['Newbie', 'Low', 'Medium', 'High', 'Extreme', 'Kima']);
export type Complexity = z.infer<typeof Complexity>;

export const Person = z.object({ id, name: z.string() });
export type Person = z.infer<typeof Person>;

/** The game counts: each links to its game list (GET /api/games?type=). Shown on the Fun Stats page. */
export const FrontCounts = z.object({ all: count, evil: count, good: count, other: count, inProgress: count });
export type FrontCounts = z.infer<typeof FrontCounts>;

/** A running or recently ended game. */
export const FrontGame = z.object({
  id,
  number: z.number().int().nullable(),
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
});
export type FrontGame = z.infer<typeof FrontGame>;

/** A game in Sign-up on the front page. */
export const FrontSignup = z.object({
  id,
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  /** Starts when full: no start date is shown. */
  whenFull: z.boolean(),
  startDate: time.nullable(),
  dusk: clock.nullable(),
  dawn: clock.nullable(),
  dayMinutes: count.nullable(),
  nightMinutes: count.nullable(),
  automod: z.boolean(),
  players: count,
  maxPlayers: z.number().int().nullable(),
  moderators: z.array(Person),
});
export type FrontSignup = z.infer<typeof FrontSignup>;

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
export type Front = z.infer<typeof Front>;

export const FrontMarker = z.object({
  gameId: id,
  /** You play, played or moderate it (and it hasn't ended, or is one of your 10 latest). */
  signedUp: z.boolean(),
  /** Unread chat in one of your rooms of it. */
  newChat: z.boolean(),
  needsReplacement: z.boolean(),
});
export type FrontMarker = z.infer<typeof FrontMarker>;

export const GAME_LIST_TYPES = ['all', 'evil', 'good', 'other', 'in_progress', 'missing_info'] as const;
export const GameListQuery = z.object({ type: z.enum(GAME_LIST_TYPES).default('all') });
export type GameListType = (typeof GAME_LIST_TYPES)[number];

export const GameListItem = z.object({
  id,
  number: z.number().int().nullable(),
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  status: z.string(),
  phase: z.enum(['day', 'night']),
  day: count,
  winner: z.enum(['Evil', 'Good', 'Other']).nullable(),
  moderators: z.array(Person),
});
export type GameListItem = z.infer<typeof GameListItem>;

export const Signup = z.object({
  id,
  threadId: id.nullable(),
  title: z.string(),
  complex: Complexity,
  moderators: z.array(Person),
  /** How many have signed up. */
  signed: count,
  maxPlayers: z.number().int().nullable(),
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
export type Signup = z.infer<typeof Signup>;

export const MyGameOrders = z.object({
  actionCount: count,
  /** How many of your actions have an order in today. */
  orderCount: count,
  locked: z.boolean(),
  alive: z.boolean(),
});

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
  autoVt: z.enum(['No', 'lhv', 'lhlv']),
  /** Your order state; null when you have no actions in it. */
  orders: MyGameOrders.nullable(),
  /** The current day's tally (Games.day; at night, the day just ended); null before Day 1 or with no vote counter. */
  tally: CardTally.nullable(),
});
export type MyGame = z.infer<typeof MyGame>;

export const ModeratedGame = z.object({
  id,
  threadId: id.nullable(),
  title: z.string(),
  status: z.enum(['Sign-up', 'Scheduled', 'Unknown']),
  startDate: time.nullable(),
});
export type ModeratedGame = z.infer<typeof ModeratedGame>;

export const ActivePeople = z.object({ players: z.array(Person), moderators: z.array(Person) });
export type ActivePeople = z.infer<typeof ActivePeople>;

/** Games: the title anywhere, so spaces around the text don't matter. */
export const SearchQuery = z.object({ q: z.string().trim().min(1).max(100) });
/** Players: from the start of the name; leading spaces are dropped (in SQL), others count (names hold them). */
export const PlayerSearchQuery = z.object({ q: z.string().max(100).refine((q) => q.trim() !== '') });

export const PlayerHit = Person;
export type PlayerHit = Person;

export const GameHit = z.object({
  id,
  number: z.number().int().nullable(),
  title: z.string(),
  threadId: id.nullable(),
  status: z.string(),
});
export type GameHit = z.infer<typeof GameHit>;
