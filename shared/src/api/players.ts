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
/** A calendar date, "YYYY-MM-DD". */
const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const Person = z.object({ id, name: z.string() });

/** The answer of GET /api/players/by-name/:name: the account's id and name. */
export const PlayerRef = Person;
/** A player's id and name. */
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
/** A game in one of the stats page's short lists. */
export type PlayerListGame = z.infer<typeof PlayerListGame>;

/** A Wolfy Award the player won, for themselves or for a game they moderated. */
export const WolfyWin = z.object({
  award: z.string(),
  year: z.number().int(),
  /** The BGG article announcing it. */
  post: z.number().int().nullable(),
  /** For an award to a game they moderated; null for their own. */
  game: z.object({ id, threadId: z.number().int().nullable(), title: z.string() }).nullable(),
});
/** A Wolfy Award the player won. */
export type WolfyWin = z.infer<typeof WolfyWin>;

/** A week the player was Wolf of the Week: its number, start date ("YYYY-MM-DD") and BGG thread. */
export const WotwWin = z.object({ num: z.number().int(), startDate: date.nullable(), threadId: z.number().int() });
/** A Wolf of the Week win. */
export type WotwWin = z.infer<typeof WotwWin>;

/** The answer of GET /api/players/:id: the player's stats page. */
export const PlayerSummary = z.object({
  id,
  name: z.string(),
  /** Games played and the player's rank by games played (null: unranked). */
  played: z.object({ games: count, rank: count.nullable() }),
  /** Games moderated and the rank by games moderated (null: unranked). */
  moderated: z.object({ games: count, rank: count.nullable() }),
  /** Other players who shared a Finished game with them. */
  playedWith: count,
  /** The page's short game lists. */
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
/** A player's stats page. */
export type PlayerSummary = z.infer<typeof PlayerSummary>;

/** A seat's result in a game: Won, Lost, Other or Unknown. */
export const GameResult = z.enum(['Won', 'Lost', 'Other', 'Unknown']);
/** A seat's result in a game. */
export type GameResult = z.infer<typeof GameResult>;
/** A team: Good, Evil or Other. */
export const Side = z.enum(['Good', 'Evil', 'Other']);
/** A team: Good, Evil or Other. */
export type Side = z.infer<typeof Side>;

/** One holder of a seat, in a games-played row. */
export const SeatHolderRef = z.object({
  id,
  name: z.string(),
  /** 1: signed up for the seat; 2 and on: replacements, in order. */
  holderNumber: z.number().int().positive(),
  /** When a replacement took the seat: "Day" or "Night" and its number. */
  period: z.enum(['Day', 'Night']).nullable(),
  number: z.number().int().nullable(),
});

/**
 * One game the player played (a row of GET /api/players/:id/games-played). The role, result, death and comment are null unless you may see them.
 */
export const GamePlayed = z.object({
  game: z.object({ id, number: z.number().int(), title: z.string(), threadId: z.number().int().nullable(), status: GameStatus }),
  seatId: id,
  /** 1: they signed up for the seat; 2 and on: they replaced into it. */
  holderNumber: z.number().int().positive(),
  /** Everyone who held the seat, in order. */
  holders: z.array(SeatHolderRef),
  /** The player's posts in the game. */
  posts: count,
  /** Whether the fields below are shown to you (else they're null). */
  visible: z.boolean(),
  result: GameResult.nullable(),
  roleName: z.string().nullable(),
  roleType: z.string().nullable(),
  side: Side.nullable(),
  /** When the seat died, or Alive; null when hidden from you. */
  death: z.object({ phase: z.enum(['Alive', 'Day', 'Night']), day: z.number().int().nullable() }).nullable(),
  /** Their own comment, cleaned HTML. */
  comment: z.string().nullable(),
});
/** A game the player played. */
export type GamePlayed = z.infer<typeof GamePlayed>;

/** Games of one result: counted over Finished games only. */
export const ResultCounts = z.object({ Won: count, Lost: count, Other: count, Unknown: count, decided: count });
/** Results counted over Finished games; decided is Won + Lost. */
export type ResultCounts = z.infer<typeof ResultCounts>;

/** The answer of GET /api/players/:id/games-played: the result counts, overall and by team, and every game. */
export const GamesPlayed = z.object({
  player: Person,
  results: z.object({ all: ResultCounts, Good: ResultCounts, Evil: ResultCounts, Other: ResultCounts }),
  games: z.array(GamePlayed),
});
/** A player's games played and result counts. */
export type GamesPlayed = z.infer<typeof GamesPlayed>;

/** A game the player moderated (GET /api/players/:id/games-moderated). */
export const GameModerated = z.object({
  id,
  number: z.number().int(),
  title: z.string(),
  threadId: z.number().int().nullable(),
  status: GameStatus,
  /** Their moderator's comment on the game (cleaned HTML), or null. */
  comment: z.string().nullable(),
  /** Their posts in the game's thread. */
  posts: count,
});
/** A game the player moderated. */
export type GameModerated = z.infer<typeof GameModerated>;

/** Another player who shared Finished games with this one, and how many (GET /api/players/:id/played-with). */
export const PlayedWith = z.object({ id, name: z.string(), games: count });
/** A player shared games with, and how many. */
export type PlayedWith = z.infer<typeof PlayedWith>;
/** A game two players shared (GET /api/players/:id/played-with?with=). */
export const PlayedGame = z.object({ id, number: z.number().int().nullable(), title: z.string(), threadId: z.number().int().nullable() });
/** A game two players shared. */
export type PlayedGame = z.infer<typeof PlayedGame>;
/**
 * The query of GET /api/players/:id/played-with: with another player's id, the games they shared; without, everyone played with.
 */
export const PlayedWithQuery = z.object({ with: z.coerce.number().int().positive().optional() });

/** A trimmed one-line text of at most `max` characters. */
const short = (max: number) => z.string().trim().max(max);
/** A long profile text (HTML, cleaned on the way in), at most 2,000 characters. */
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
  /** The time zone's one-letter code (see GET /api/timezones). */
  timeZone: z.string().length(1).nullable(),
  mbti: long.nullable(),
  freeHours: long.nullable(),
  job: long.nullable(),
  family: long.nullable(),
  religion: long.nullable(),
  /** New chat messages shown at once; 0 = all. */
  maxMessages: z.number().int().min(0).max(100000),
  comments: long.nullable(),
  /** Your default chat color. */
  chatColor: ColorInput,
});
/** The body of PUT /api/me/profile. */
export type ProfileInput = z.infer<typeof ProfileInput>;

/** A player's profile (GET /api/players/:id/profile; also the answer of PUT /api/me/profile). */
export const Profile = z.object({
  id,
  name: z.string(),
  /** False when they never made one: the fields below are then null. */
  hasProfile: z.boolean(),
  /** The BGG avatar (/avatars/…), or null. */
  avatar: z.string().nullable(),
  realName: z.string().nullable(),
  email: z.string().nullable(),
  twitter: z.string().nullable(),
  nameOrigin: z.string().nullable(),
  /** Their age in years, from the birthday. */
  age: z.number().int().nullable(),
  /** Your own birthday, on your own profile only. */
  birthday: date.nullable(),
  gender: z.enum(['M', 'F']).nullable(),
  location: z.string().nullable(),
  /** Their time zone's code, GMT offset (whole hours, standard time) and description. */
  timeZone: z.object({ zone: z.string(), gmt: z.number(), description: z.string() }).nullable(),
  mbti: z.string().nullable(),
  freeHours: z.string().nullable(),
  job: z.string().nullable(),
  family: z.string().nullable(),
  religion: z.string().nullable(),
  /** New chat messages shown at once; 0 = all. */
  maxMessages: z.number().int().nullable(),
  comments: z.string().nullable(),
  chatColor: z.string().nullable(),
  /** Their Wolf of the Week wins. */
  wotw: z.array(WotwWin),
  /** It's your own: you may edit it. */
  mine: z.boolean(),
});
/** A player's profile. */
export type Profile = z.infer<typeof Profile>;

/** The shortest new password, in characters (Unicode code points, after NFKC normalization). */
export const PASSWORD_MIN_CHARS = 12;
/** The longest new password, in characters (Argon2 has no limit of its own; this keeps a request small). */
export const PASSWORD_MAX_CHARS = 1000;

/**
 * The body of PUT /api/me/password: your current password and the new one. Logs out your other browsers.
 * The lengths here only bound the request (a character can be several UTF-16 units); the server applies
 * the password rules (PASSWORD_MIN_CHARS, PASSWORD_MAX_CHARS and the rest).
 */
export const PasswordChange = z.object({ current: z.string().min(1).max(4096), new: z.string().min(1).max(4096) });
/** A password change. */
export type PasswordChange = z.infer<typeof PasswordChange>;

/**
 * The body of PUT /api/games/:id/comment: your comment on a game you played (HTML, cleaned on the way in). `seat` picks the seat when you held two.
 */
export const CommentInput = z.object({ seat: id.optional(), text: z.string().max(2000) });
/** Your comment on a game you played. */
export type CommentInput = z.infer<typeof CommentInput>;
/** The body of PUT /api/games/:id/moderator-comment: your comment on a game you moderated. */
export const ModeratorCommentInput = z.object({ text: z.string().max(2000) });
/** Your comment on a game you moderated. */
export type ModeratorCommentInput = z.infer<typeof ModeratorCommentInput>;

/** A player's place on a ranks list: games counted and rank. */
export const Rank = z.object({ id, name: z.string(), games: count, rank: count });
/** A player's place on a ranks list. */
export type Rank = z.infer<typeof Rank>;
/** The answer of GET /api/ranks (public): ranks by games played and by games moderated. */
export const Ranks = z.object({ played: z.array(Rank), moderated: z.array(Rank) });
/** The ranks lists. */
export type Ranks = z.infer<typeof Ranks>;

/** A Wolfy Award (GET /api/wolfys): to a player or to a game. */
export const WolfyAward = z.object({
  year: z.number().int(),
  award: z.string(),
  /** The BGG article announcing it, or null. */
  post: z.number().int().nullable(),
  /** A player's award. */
  player: Person.nullable(),
  /** A game's award, with its moderators. */
  game: z
    .object({ id, number: z.number().int().nullable(), title: z.string(), threadId: z.number().int().nullable(), moderators: z.array(Person) })
    .nullable(),
});
/** A Wolfy Award. */
export type WolfyAward = z.infer<typeof WolfyAward>;

/** One Wolf of the Week (GET /api/wotw): its number, start date ("YYYY-MM-DD"), BGG thread and player. */
export const WotwWeek = z.object({ id, num: z.number().int(), startDate: date.nullable(), threadId: z.number().int(), player: Person });
/** One Wolf of the Week. */
export type WotwWeek = z.infer<typeof WotwWeek>;
/** The body of POST /api/wotw (levels 1-2): a new Wolf of the Week. */
export const WotwInput = z.object({ player: id, num: z.number().int().positive(), startDate: date.nullable(), threadId: z.number().int().positive() });
/** A new Wolf of the Week. */
export type WotwInput = z.infer<typeof WotwInput>;
