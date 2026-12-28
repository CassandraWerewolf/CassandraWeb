// Players and their pages, as the API uses them (step 5.4a): the stats page,
// games played and moderated, played-with, profiles, comments, ranks, the
// Wolfy Awards and Wolf of the Week. The rules (who sees a role, whose
// comment or profile you may write) are in SQL (sql/procedures/players/);
// this module calls the procedures as the logged-in user, cleans stored and
// typed HTML, and turns the rows into the shapes of cassy-shared/api
// players.ts.

import type {
  CommentInput,
  GameModerated,
  GamePlayed,
  GameResult,
  GamesPlayed,
  PlayedGame,
  PlayedWith,
  PlayerListGame,
  PlayerRef,
  PlayerSummary,
  Profile,
  ProfileInput,
  Ranks,
  ResultCounts,
  WolfyAward,
  WotwInput,
  WotwWeek,
} from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { avatarUrl } from '../avatars/names.ts';
import { callProc, ProcRefusal } from '../db/callProc.ts';
import { safeHtml } from '../html/safeHtml.ts';
import { PermissionDenied } from '../permissions.ts';

/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
const person = z.object({ id: z.number(), name: z.string() });
/** A JSON list of people ({id, name}); null becomes an empty list. */
const people = json(z.array(person).nullable()).transform((p) => p ?? []);
const complex = z.enum(['Newbie', 'Low', 'Medium', 'High', 'Extreme', 'Kima']);
const status = z.enum(['Finished', 'In Progress', 'Sign-up', 'Sub-Thread', 'Unknown', 'Canceled']);
const wotwWins = json(
  z.array(z.object({ num: z.number(), start_date: z.string().nullable(), thread_id: z.number() })).nullable(),
).transform((w) => (w ?? []).map((x) => ({ num: x.num, startDate: x.start_date, threadId: x.thread_id })));

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/** Cleaned HTML of a comment or profile text, or null for none. */
export function cleanedText(text: string | null | undefined): string | null {
  if (text === null || text === undefined || text.trim() === '') return null;
  const html = safeHtml(text, ['a']);
  return html.trim() === '' ? null : html;
}

/** A short one-line field (a name, an address): trimmed text, null when empty. */
function plain(text: string | null | undefined): string | null {
  const t = text?.trim() ?? '';
  return t === '' ? null : t;
}

/** The player a page names; an unknown one is a 404, not an empty page. */
async function playerRef(auth: RequestAuth, playerId: number): Promise<PlayerRef> {
  const rows = await callProc(auth.account, 'player_name', [playerId]);
  if (rows.length === 0) throw new ProcRefusal('player_name', 'player_not_found');
  return person.parse(rows[0]);
}

/**
 * Checks that a player exists.
 * @throws ProcRefusal player_not_found when not.
 */
async function requirePlayer(auth: RequestAuth, playerId: number): Promise<void> {
  await playerRef(auth, playerId);
}

// ---------------------------------------------------------------------------
// The address: /player/:name.

/**
 * The account behind /player/:name (player_by_name).
 * @throws ProcRefusal player_not_found for an unknown name.
 */
export async function playerByName(auth: RequestAuth, name: string): Promise<PlayerRef> {
  requireUser(auth);
  const rows = await callProc(auth.account, 'player_by_name', [name]);
  if (rows.length === 0) throw new ProcRefusal('player_by_name', 'player_not_found');
  return person.parse(rows[0]);
}

// ---------------------------------------------------------------------------
// The stats page.

const SummaryRow = z.object({
  id: z.number(),
  name: z.string(),
  games_played: z.coerce.number(),
  played_rank: z.coerce.number().nullable(),
  games_moderated: z.coerce.number(),
  moderated_rank: z.coerce.number().nullable(),
  played_with: z.coerce.number(),
  wolfys: json(
    z
      .array(
        z.object({
          award: z.string(),
          year: z.number(),
          post: z.number().nullable(),
          game_id: z.number().nullable(),
          thread_id: z.number().nullable(),
          title: z.string().nullable(),
        }),
      )
      .nullable(),
  ),
  wotw: wotwWins,
});

const LIST_NAMES = ['signed_up', 'playing', 'last_played', 'moderating', 'will_moderate', 'last_moderated'] as const;
const ListRow = z.object({
  list: z.enum(LIST_NAMES),
  id: z.number(),
  number: z.number().nullable(),
  thread_id: z.number().nullable(),
  title: z.string(),
  complex,
  swf: z.enum(['Yes', 'No']),
  start_date: z.string().nullable(),
  moderators: people,
  posts: z.coerce.number(),
});

/**
 * A player's stats page (player_summary).
 * @throws ProcRefusal player_not_found for an unknown player.
 */
export async function playerSummary(auth: RequestAuth, playerId: number): Promise<PlayerSummary> {
  requireUser(auth);
  const rows = await callProc(auth.account, 'player_summary', [playerId]);
  if (rows.length === 0) throw new ProcRefusal('player_summary', 'player_not_found');
  const s = SummaryRow.parse(rows[0]);
  const lists: Record<(typeof LIST_NAMES)[number], PlayerListGame[]> = {
    signed_up: [],
    playing: [],
    last_played: [],
    moderating: [],
    will_moderate: [],
    last_moderated: [],
  };
  for (const raw of await callProc(auth.account, 'player_game_lists', [playerId])) {
    const r = ListRow.parse(raw);
    lists[r.list].push({
      id: r.id,
      number: r.number,
      threadId: r.thread_id,
      title: r.title,
      complex: r.complex,
      startsWhenFull: r.swf === 'Yes',
      startDate: r.start_date,
      moderators: r.moderators,
      posts: r.posts,
    });
  }
  return {
    id: s.id,
    name: s.name,
    played: { games: s.games_played, rank: s.played_rank },
    moderated: { games: s.games_moderated, rank: s.moderated_rank },
    playedWith: s.played_with,
    lists: {
      signedUp: lists.signed_up,
      playing: lists.playing,
      lastPlayed: lists.last_played,
      moderating: lists.moderating,
      willModerate: lists.will_moderate,
      lastModerated: lists.last_moderated,
    },
    wolfys: (s.wolfys ?? []).map((w) => ({
      award: w.award,
      year: w.year,
      post: w.post,
      game: w.game_id === null ? null : { id: w.game_id, threadId: w.thread_id, title: w.title ?? '' },
    })),
    wotw: s.wotw,
  };
}

// ---------------------------------------------------------------------------
// Games played.

const result = z.enum(['Won', 'Lost', 'Other', 'Unknown']);
const side = z.enum(['Good', 'Evil', 'Other']);

const PlayedRow = z.object({
  game_id: z.number(),
  number: z.number(),
  title: z.string(),
  thread_id: z.number().nullable(),
  status,
  seat_id: z.number(),
  holder_number: z.number(),
  holders: json(
    z.array(
      z.object({
        id: z.number(),
        name: z.string(),
        holder_number: z.number(),
        period: z.enum(['Day', 'Night']).nullable(),
        number: z.number().nullable(),
      }),
    ),
  ),
  posts: z.coerce.number(),
  visible: flag,
  result: result.nullable(),
  role_name: z.string().nullable(),
  role_type: z.string().nullable(),
  side: z.union([side, z.literal('')]).nullable(),
  death_phase: z.enum(['', 'Alive', 'Day', 'Night']).nullable(),
  death_day: z.number().nullable(),
  comment: z.string().nullable(),
});

const CountRow = z.object({ side: side.nullable(), result, games: z.coerce.number() });

/** Result counts of zero. */
const emptyCounts = (): ResultCounts => ({ Won: 0, Lost: 0, Other: 0, Unknown: 0, decided: 0 });

/** Wins and losses overall and by team; "decided" is Won + Lost, as the old page's Total. */
export function resultCounts(rows: Array<{ side: 'Good' | 'Evil' | 'Other' | null; result: GameResult; games: number }>): GamesPlayed['results'] {
  const out = { all: emptyCounts(), Good: emptyCounts(), Evil: emptyCounts(), Other: emptyCounts() };
  for (const r of rows) {
    const targets = r.side ? [out.all, out[r.side]] : [out.all];
    for (const t of targets) {
      t[r.result] += r.games;
      if (r.result === 'Won' || r.result === 'Lost') t.decided += r.games;
    }
  }
  return out;
}

/** The games a player played, as far as the viewer may see each, with the result counts (player_games_played). */
export async function playerGamesPlayed(auth: RequestAuth, playerId: number): Promise<GamesPlayed> {
  const viewer = requireUser(auth);
  const ref = await playerRef(auth, playerId);
  const games: GamePlayed[] = (await callProc(auth.account, 'player_games_played', [viewer, playerId])).map((raw) => {
    const r = PlayedRow.parse(raw);
    return {
      game: { id: r.game_id, number: r.number, title: r.title, threadId: r.thread_id, status: r.status },
      seatId: r.seat_id,
      holderNumber: r.holder_number,
      holders: r.holders.map((h) => ({ id: h.id, name: h.name, holderNumber: h.holder_number, period: h.period, number: h.number })),
      posts: r.posts,
      visible: r.visible,
      result: r.result,
      roleName: r.role_name,
      roleType: r.role_type,
      side: r.side || null,
      death: r.death_phase ? { phase: r.death_phase, day: r.death_day } : null,
      comment: cleanedText(r.comment),
    };
  });
  const counts = (await callProc(auth.account, 'player_result_counts', [playerId])).map((raw) => CountRow.parse(raw));
  return { player: ref, results: resultCounts(counts), games };
}

// ---------------------------------------------------------------------------
// Games moderated, played with.

const ModeratedRow = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  thread_id: z.number().nullable(),
  status,
  comment: z.string().nullable(),
  posts: z.coerce.number(),
});

/** The games a player moderated, their comments cleaned (player_games_moderated). */
export async function playerGamesModerated(auth: RequestAuth, playerId: number): Promise<GameModerated[]> {
  requireUser(auth);
  await requirePlayer(auth, playerId);
  return (await callProc(auth.account, 'player_games_moderated', [playerId])).map((raw) => {
    const r = ModeratedRow.parse(raw);
    return { id: r.id, number: r.number, title: r.title, threadId: r.thread_id, status: r.status, comment: cleanedText(r.comment), posts: r.posts };
  });
}

/** The players a player shared Finished games with, and how many (played_with_counts). */
export async function playedWith(auth: RequestAuth, playerId: number): Promise<PlayedWith[]> {
  requireUser(auth);
  await requirePlayer(auth, playerId);
  const row = z.object({ id: z.number(), name: z.string(), games: z.coerce.number() });
  return (await callProc(auth.account, 'played_with_counts', [playerId])).map((r) => row.parse(r));
}

/** The games two players shared (played_together). */
export async function playedTogether(auth: RequestAuth, playerId: number, otherId: number): Promise<PlayedGame[]> {
  requireUser(auth);
  await requirePlayer(auth, playerId);
  await requirePlayer(auth, otherId);
  const row = z.object({ id: z.number(), number: z.number().nullable(), title: z.string(), thread_id: z.number().nullable() });
  return (await callProc(auth.account, 'played_together', [playerId, otherId])).map((raw) => {
    const r = row.parse(raw);
    return { id: r.id, number: r.number, title: r.title, threadId: r.thread_id };
  });
}

// ---------------------------------------------------------------------------
// Profiles.

const ProfileRow = z.object({
  id: z.number(),
  name: z.string(),
  has_profile: flag,
  avatar: z.string().nullable(),
  rl_name: z.string().nullable(),
  email_addr: z.string().nullable(),
  twitter_name: z.string().nullable(),
  name_origin: z.string().nullable(),
  gender: z.enum(['M', 'F']).nullable(),
  location: z.string().nullable(),
  mbti: z.string().nullable(),
  free_hours: z.string().nullable(),
  job: z.string().nullable(),
  family: z.string().nullable(),
  religion: z.string().nullable(),
  max_messages: z.number().nullable(),
  comments: z.string().nullable(),
  chat_color: z.string().nullable(),
  age: z.coerce.number().nullable(),
  b_date: z.string().nullable(),
  time_zone: z.string().nullable(),
  gmt: z.coerce.number().nullable(),
  zone_description: z.string().nullable(),
  wotw: wotwWins,
});

/**
 * A player's profile (profile_get); the birthday only on your own.
 * @throws ProcRefusal player_not_found for an unknown player.
 */
export async function playerProfile(auth: RequestAuth, playerId: number): Promise<Profile> {
  const viewer = requireUser(auth);
  const rows = await callProc(auth.account, 'profile_get', [viewer, playerId]);
  if (rows.length === 0) throw new ProcRefusal('profile_get', 'player_not_found');
  const r = ProfileRow.parse(rows[0]);
  return {
    id: r.id,
    name: r.name,
    hasProfile: r.has_profile,
    avatar: avatarUrl(r.avatar),
    realName: plain(r.rl_name),
    email: plain(r.email_addr),
    twitter: plain(r.twitter_name),
    nameOrigin: cleanedText(r.name_origin),
    age: r.age,
    birthday: r.b_date,
    gender: r.gender,
    location: plain(r.location),
    timeZone: r.time_zone && r.gmt !== null ? { zone: r.time_zone, gmt: r.gmt, description: r.zone_description ?? '' } : null,
    mbti: cleanedText(r.mbti),
    freeHours: cleanedText(r.free_hours),
    job: cleanedText(r.job),
    family: cleanedText(r.family),
    religion: cleanedText(r.religion),
    maxMessages: r.max_messages,
    comments: cleanedText(r.comments),
    chatColor: r.chat_color,
    wotw: r.wotw,
    mine: r.id === viewer,
  };
}

/** Save your own profile (never anyone else's: the procedure takes the logged-in user). */
export async function saveProfile(auth: RequestAuth, p: ProfileInput): Promise<Profile> {
  const user = requireUser(auth);
  await callProc(auth.account, 'profile_set', [
    user,
    plain(p.realName),
    plain(p.email),
    plain(p.twitter),
    cleanedText(p.nameOrigin),
    p.birthday,
    p.gender,
    plain(p.location),
    p.timeZone,
    cleanedText(p.mbti),
    cleanedText(p.freeHours),
    cleanedText(p.job),
    cleanedText(p.family),
    cleanedText(p.religion),
    p.maxMessages,
    cleanedText(p.comments),
    p.chatColor,
  ]);
  return playerProfile(auth, user);
}

// ---------------------------------------------------------------------------
// Comments.

/** Your own comment on a game you held a seat in; empty clears it. */
export async function saveGameComment(auth: RequestAuth, gameId: number, input: CommentInput): Promise<{ seatId: number }> {
  const user = requireUser(auth);
  const rows = await callProc(auth.account, 'seat_comment_set', [user, gameId, input.seat ?? null, cleanedText(input.text)]);
  return { seatId: z.object({ seat_id: z.number() }).parse(rows[0]).seat_id };
}

/** Your own comment on a game you moderated; empty clears it. */
export async function saveModeratorComment(auth: RequestAuth, gameId: number, text: string): Promise<{ ok: true }> {
  const user = requireUser(auth);
  await callProc(auth.account, 'moderator_comment_set', [user, gameId, cleanedText(text)]);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Ranks, Wolfy Awards, Wolf of the Week.

const RankRow = z.object({ id: z.number(), name: z.string(), games: z.coerce.number(), rank: z.coerce.number() });

/** The Ranks page: players by games played and moderated. Public: the guest account runs it for everyone. */
export async function ranks(auth: RequestAuth): Promise<Ranks> {
  const [played, moderated] = await Promise.all([
    callProc(auth.account, 'ranks_played', []),
    callProc(auth.account, 'ranks_moderated', []),
  ]);
  return { played: played.map((r) => RankRow.parse(r)), moderated: moderated.map((r) => RankRow.parse(r)) };
}

// A UNION of int columns comes back from the driver as text: read numbers either way.
const unionNumber = z.union([z.number(), z.string().regex(/^-?\d+$/).transform(Number)]);

const WolfyRow = z.object({
  year: unionNumber,
  kind: z.enum(['player', 'game']),
  award: z.string(),
  post: unionNumber.nullable(),
  user_id: unionNumber.nullable(),
  name: z.string().nullable(),
  game_id: unionNumber.nullable(),
  number: unionNumber.nullable(),
  title: z.string().nullable(),
  thread_id: unionNumber.nullable(),
  moderators: people,
});

/** Every Wolfy Award (wolfy_awards_list). */
export async function wolfyAwards(auth: RequestAuth): Promise<WolfyAward[]> {
  requireUser(auth);
  return (await callProc(auth.account, 'wolfy_awards_list', [])).map((raw) => {
    const r = WolfyRow.parse(raw);
    return {
      year: r.year,
      award: r.award,
      post: r.post,
      player: r.kind === 'player' && r.user_id !== null ? { id: r.user_id, name: r.name ?? '' } : null,
      game:
        r.kind === 'game' && r.game_id !== null
          ? { id: r.game_id, number: r.number, title: r.title ?? '', threadId: r.thread_id, moderators: r.moderators }
          : null,
    };
  });
}

const WotwRow = z.object({
  id: z.number(),
  num: z.number(),
  start_date: z.string().nullable(),
  thread_id: z.number(),
  user_id: z.number(),
  name: z.string(),
});

/** Every Wolf of the Week (wotw_list). */
export async function wolvesOfTheWeek(auth: RequestAuth): Promise<WotwWeek[]> {
  requireUser(auth);
  return (await callProc(auth.account, 'wotw_list', [])).map((raw) => {
    const r = WotwRow.parse(raw);
    return { id: r.id, num: r.num, startDate: r.start_date, threadId: r.thread_id, player: { id: r.user_id, name: r.name } };
  });
}

/** Adds a Wolf of the Week. Levels 1-2 (the route's maxLevel; the procedure is granted to staff and admin only). */
export async function addWolfOfTheWeek(auth: RequestAuth, w: WotwInput): Promise<{ id: number }> {
  requireUser(auth);
  const rows = await callProc(auth.account, 'wotw_add', [w.player, w.num, w.startDate, w.threadId]);
  return { id: z.object({ id: z.coerce.number() }).parse(rows[0]).id };
}
