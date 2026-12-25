// Players and their pages (step 5.4a): stats, games played and moderated,
// played-with, profiles, comments, ranks, Wolfy Awards, Wolf of the Week and
// your password. Logged in, as the old pages, except the ranks (public).
//
//   GET /api/players/by-name/:name          → PlayerRef     the account behind /player/:name
//   GET /api/players/:id                    → PlayerSummary the stats page
//   GET /api/players/:id/games-played       → GamesPlayed
//   GET /api/players/:id/games-moderated    → GameModerated[]
//   GET /api/players/:id/played-with        → PlayedWith[]
//   GET /api/players/:id/played-with?with=  → PlayedGame[]  the games two players shared
//   GET /api/players/:id/profile            → Profile
//   PUT /api/me/profile        ProfileInput     → Profile (yours)
//   PUT /api/me/password       PasswordChange   → {ok}      logs out your other browsers
//   PUT /api/games/:id/comment            {seat?, text} → {seatId}  your comment on a game you played
//   PUT /api/games/:id/moderator-comment  {text}        → {ok}      on a game you moderated
//   GET /api/ranks              → Ranks (public)
//   GET /api/wolfys             → WolfyAward[]
//   GET /api/wotw               → WotwWeek[]
//   POST /api/wotw  WotwInput   → {id}  levels 1-2
//
// Roles, results, deaths and comments in "games played" are null unless you
// may see them (the game is Finished, a sub-thread's main game is, you edit
// the game, or you held the seat): decided in SQL. Comments and the long
// profile texts are cleaned HTML: show them with the safe renderer. Dates
// (birthdays, Wolf of the Week) are "YYYY-MM-DD"; game start times are UTC.
import { z } from 'zod';
import { GameStatus } from './game.ts';
import { ColorInput } from './chatSetup.ts';
import { Complexity } from './games.ts';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const Person = z.object({ id, name: z.string() });

export const PlayerRef = Person;
export type PlayerRef = z.infer<typeof PlayerRef>;

/** A game in one of the stats page's short lists. */
export const PlayerListGame = z.object({
  id,
  number: z.number().int().nullable(),
  threadId: z.number().int().nullable(),
  title: z.string(),
  complex: Complexity,
  startsWhenFull: z.boolean(),
  /** UTC (ISO 8601). */
  startDate: z.string().nullable(),
  moderators: z.array(Person),
  /** The player's posts in it. */
  posts: count,
});
export type PlayerListGame = z.infer<typeof PlayerListGame>;

export const WolfyWin = z.object({
  award: z.string(),
  year: z.number().int(),
  /** The BGG article announcing it. */
  post: z.number().int().nullable(),
  /** For an award to a game they moderated; null for their own. */
  game: z.object({ id, threadId: z.number().int().nullable(), title: z.string() }).nullable(),
});
export type WolfyWin = z.infer<typeof WolfyWin>;

export const WotwWin = z.object({ num: z.number().int(), startDate: date.nullable(), threadId: z.number().int() });
export type WotwWin = z.infer<typeof WotwWin>;

export const PlayerSummary = z.object({
  id,
  name: z.string(),
  played: z.object({ games: count, rank: count.nullable() }),
  moderated: z.object({ games: count, rank: count.nullable() }),
  /** Other players who shared a Finished game with them. */
  playedWith: count,
  lists: z.object({
    signedUp: z.array(PlayerListGame),
    playing: z.array(PlayerListGame),
    lastPlayed: z.array(PlayerListGame),
    moderating: z.array(PlayerListGame),
    willModerate: z.array(PlayerListGame),
    lastModerated: z.array(PlayerListGame),
  }),
  wolfys: z.array(WolfyWin),
  wotw: z.array(WotwWin),
});
export type PlayerSummary = z.infer<typeof PlayerSummary>;

export const GameResult = z.enum(['Won', 'Lost', 'Other', 'Unknown']);
export type GameResult = z.infer<typeof GameResult>;
export const Side = z.enum(['Good', 'Evil', 'Other']);
export type Side = z.infer<typeof Side>;

export const SeatHolderRef = z.object({
  id,
  name: z.string(),
  holderNumber: z.number().int().positive(),
  /** When a replacement took the seat: "Day" or "Night" and its number. */
  period: z.enum(['Day', 'Night']).nullable(),
  number: z.number().int().nullable(),
});

export const GamePlayed = z.object({
  game: z.object({ id, number: z.number().int(), title: z.string(), threadId: z.number().int().nullable(), status: GameStatus }),
  seatId: id,
  /** 1: they signed up for the seat; 2 and on: they replaced into it. */
  holderNumber: z.number().int().positive(),
  holders: z.array(SeatHolderRef),
  posts: count,
  /** Whether the fields below are shown to you (else they're null). */
  visible: z.boolean(),
  result: GameResult.nullable(),
  roleName: z.string().nullable(),
  roleType: z.string().nullable(),
  side: Side.nullable(),
  death: z.object({ phase: z.enum(['Alive', 'Day', 'Night']), day: z.number().int().nullable() }).nullable(),
  /** Their own comment, cleaned HTML. */
  comment: z.string().nullable(),
});
export type GamePlayed = z.infer<typeof GamePlayed>;

/** Games of one result: counted over Finished games only. */
export const ResultCounts = z.object({ Won: count, Lost: count, Other: count, Unknown: count, decided: count });
export type ResultCounts = z.infer<typeof ResultCounts>;

export const GamesPlayed = z.object({
  player: Person,
  results: z.object({ all: ResultCounts, Good: ResultCounts, Evil: ResultCounts, Other: ResultCounts }),
  games: z.array(GamePlayed),
});
export type GamesPlayed = z.infer<typeof GamesPlayed>;

export const GameModerated = z.object({
  id,
  number: z.number().int(),
  title: z.string(),
  threadId: z.number().int().nullable(),
  status: GameStatus,
  comment: z.string().nullable(),
  posts: count,
});
export type GameModerated = z.infer<typeof GameModerated>;

export const PlayedWith = z.object({ id, name: z.string(), games: count });
export type PlayedWith = z.infer<typeof PlayedWith>;
export const PlayedGame = z.object({ id, number: z.number().int().nullable(), title: z.string(), threadId: z.number().int().nullable() });
export type PlayedGame = z.infer<typeof PlayedGame>;
export const PlayedWithQuery = z.object({ with: z.coerce.number().int().positive().optional() });

const short = (max: number) => z.string().trim().max(max);
const long = z.string().max(2000);

/** What you may change on your profile; empty strings mean "none". */
export const ProfileInput = z.object({
  realName: short(50).nullable(),
  email: short(50).nullable(),
  twitter: short(50).nullable(),
  nameOrigin: long.nullable(),
  birthday: date.nullable(),
  gender: z.enum(['M', 'F']).nullable(),
  location: short(200).nullable(),
  timeZone: z.string().length(1).nullable(),
  mbti: long.nullable(),
  freeHours: long.nullable(),
  job: long.nullable(),
  family: long.nullable(),
  religion: long.nullable(),
  /** New chat messages shown at once; 0 = all. */
  maxMessages: z.number().int().min(0).max(100000),
  comments: long.nullable(),
  chatColor: ColorInput,
});
export type ProfileInput = z.infer<typeof ProfileInput>;

export const Profile = z.object({
  id,
  name: z.string(),
  /** False when they never made one: the fields below are then null. */
  hasProfile: z.boolean(),
  avatar: z.string().nullable(),
  realName: z.string().nullable(),
  email: z.string().nullable(),
  twitter: z.string().nullable(),
  nameOrigin: z.string().nullable(),
  age: z.number().int().nullable(),
  /** Your own birthday, on your own profile only. */
  birthday: date.nullable(),
  gender: z.enum(['M', 'F']).nullable(),
  location: z.string().nullable(),
  timeZone: z.object({ zone: z.string(), gmt: z.number(), description: z.string() }).nullable(),
  mbti: z.string().nullable(),
  freeHours: z.string().nullable(),
  job: z.string().nullable(),
  family: z.string().nullable(),
  religion: z.string().nullable(),
  maxMessages: z.number().int().nullable(),
  comments: z.string().nullable(),
  chatColor: z.string().nullable(),
  wotw: z.array(WotwWin),
  /** It's your own: you may edit it. */
  mine: z.boolean(),
});
export type Profile = z.infer<typeof Profile>;

export const PasswordChange = z.object({ current: z.string().min(1).max(1000), new: z.string().min(1).max(1000) });
export type PasswordChange = z.infer<typeof PasswordChange>;

export const CommentInput = z.object({ seat: id.optional(), text: z.string().max(2000) });
export type CommentInput = z.infer<typeof CommentInput>;
export const ModeratorCommentInput = z.object({ text: z.string().max(2000) });
export type ModeratorCommentInput = z.infer<typeof ModeratorCommentInput>;

export const Rank = z.object({ id, name: z.string(), games: count, rank: count });
export type Rank = z.infer<typeof Rank>;
export const Ranks = z.object({ played: z.array(Rank), moderated: z.array(Rank) });
export type Ranks = z.infer<typeof Ranks>;

export const WolfyAward = z.object({
  year: z.number().int(),
  award: z.string(),
  post: z.number().int().nullable(),
  /** A player's award. */
  player: Person.nullable(),
  /** A game's award, with its moderators. */
  game: z
    .object({ id, number: z.number().int().nullable(), title: z.string(), threadId: z.number().int().nullable(), moderators: z.array(Person) })
    .nullable(),
});
export type WolfyAward = z.infer<typeof WolfyAward>;

export const WotwWeek = z.object({ id, num: z.number().int(), startDate: date.nullable(), threadId: z.number().int(), player: Person });
export type WotwWeek = z.infer<typeof WotwWeek>;
export const WotwInput = z.object({ player: id, num: z.number().int().positive(), startDate: date.nullable(), threadId: z.number().int().positive() });
export type WotwInput = z.infer<typeof WotwInput>;
