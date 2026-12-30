// One game's page, as the API uses it (step 5.3): the summary, the player
// table, the vote log, the posts, the time zone chart and the chat archive.
// The rules (who sees roles, aliases, secrets, the winner) are in SQL
// (sql/procedures/game/, sql/procedures/timezones/); this module calls the
// procedures as the logged-in user, cleans the stored HTML on the way out,
// and turns the rows into the shapes of cassy-shared/api game.ts.

import type {
  GameChatRoom,
  GamePosts,
  GameSeat,
  GameSeats,
  GameSummary,
  GameVotes,
  PostCounted,
  TimezoneChart,
  VoteEntry,
  Weekday,
} from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc, ProcRefusal } from '../db/callProc.ts';
import { votesWithoutIds, voteIdsHidden } from './voteIds.ts';
import { postHtml } from '../html/postHtml.ts';
import { safeHtml } from '../html/safeHtml.ts';
import { gameAccess, PermissionDenied } from '../permissions.ts';
import { apiTime } from './deadlines.ts';
import { clockTime, lengthMinutes } from './lists.ts';

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
const counted = z.array(z.object({ id: z.number(), name: z.string(), posts: z.coerce.number() }));
const WEEK: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/** Refuse (404) a game that doesn't exist; the lists below would just be empty. */
export async function requireGame(auth: RequestAuth, gameId: number): Promise<void> {
  requireUser(auth);
  if ((await gameAccess(auth, gameId)).status === null) throw new ProcRefusal('perm_game', 'game_not_found');
}

/** Cleaned HTML of a description or comment, or null for none. */
function cleaned(text: string | null): string | null {
  return text === null || text.trim() === '' ? null : safeHtml(text, ['a']);
}

// ---------------------------------------------------------------------------
// The thread number in the web address.

/**
 * The game a BGG thread number belongs to (game_by_thread).
 * @throws ProcRefusal game_not_found when no game has that thread.
 */
export async function gameByThread(auth: RequestAuth, thread: number): Promise<{ id: number }> {
  requireUser(auth);
  const rows = await callProc(auth.account, 'game_by_thread', [thread]);
  if (rows.length === 0) throw new ProcRefusal('game_by_thread', 'game_not_found');
  return z.object({ id: z.number() }).parse(rows[0]);
}

// ---------------------------------------------------------------------------
// The summary.

const SummaryRow = z.object({
  id: z.number(),
  number: z.number().nullable(),
  title: z.string(),
  status: z.string(),
  effective_status: z.string(),
  parent_id: z.number().nullable(),
  parent_title: z.string().nullable(),
  parent_thread_id: z.number().nullable(),
  thread_id: z.number().nullable(),
  phase: z.enum(['day', 'night']),
  day: z.number(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  aprox_length: z.number().nullable(),
  swf: z.enum(['Yes', 'No']),
  deadline_speed: z.enum(['Standard', 'Fast']),
  lynch_time: z.string().nullable(),
  na_deadline: z.string().nullable(),
  day_length: z.string().nullable(),
  night_length: z.string().nullable(),
  dusk_days: json(z.record(z.string(), z.coerce.number()).nullable()),
  max_players: z.number().nullable(),
  complex: z.enum(['Newbie', 'Low', 'Medium', 'High', 'Extreme', 'Kima']),
  description: z.string().nullable(),
  winner: z.enum(['Evil', 'Good', 'Other']).nullable(),
  auto_vt: z.enum(['No', 'lhv', 'lhlv']),
  vote_by_alias: z.enum(['No', 'Yes']),
  alias_display: z.enum(['None', 'Private', 'Public']),
  automod_id: z.number().nullable(),
  seats_total: z.coerce.number(),
  seats_alive: z.coerce.number(),
  posts_total: z.coerce.number(),
  next_collect: z.string().nullable(),
  last_collected: z.string().nullable(),
  last_article: z.number().nullable(),
  chat_rooms: z.coerce.number(),
  moderators: json(counted.nullable()),
  subthreads: json(z.array(z.object({ id: z.number(), thread_id: z.number().nullable(), title: z.string() })).nullable()),
  wolfys: json(z.array(z.object({ award: z.string(), year: z.number(), post: z.number() })).nullable()),
  can_edit: flag,
  can_close: flag,
  is_participant: flag,
  is_current_player: flag,
  can_use_chat: flag,
  my_seat: flag,
  need_to_confirm: flag,
  can_note: flag,
});

/** The day after the game ends, or its start plus its expected length (the old calendar link). */
export function calendarEnd(start: string | null, end: string | null, length: number | null): string | null {
  if (end) return apiTime(Temporal.Instant.from(end).add({ hours: 24 }));
  if (start && length !== null) return apiTime(Temporal.Instant.from(start).add({ hours: 24 * length }));
  return null;
}

/**
 * A game page's summary, as far as the logged-in user may see it (game_summary).
 * @throws ProcRefusal game_not_found for an unknown game.
 */
export async function gameSummary(auth: RequestAuth, gameId: number): Promise<GameSummary> {
  const rows = await callProc(auth.account, 'game_summary', [requireUser(auth), gameId]);
  if (rows.length === 0) throw new ProcRefusal('game_summary', 'game_not_found');
  const g = SummaryRow.parse(rows[0]);
  const days = g.dusk_days;
  return {
    id: g.id,
    number: g.number,
    title: g.title,
    status: g.status as GameSummary['status'],
    effectiveStatus: g.effective_status as GameSummary['effectiveStatus'],
    parent: g.parent_id === null ? null : { id: g.parent_id, title: g.parent_title ?? '', threadId: g.parent_thread_id },
    threadId: g.thread_id,
    phase: g.phase,
    day: g.day,
    startDate: g.start_date,
    endDate: g.end_date,
    calendarEnd: calendarEnd(g.start_date, g.end_date, g.aprox_length),
    startsWhenFull: g.swf === 'Yes',
    speed: g.deadline_speed,
    dusk: g.deadline_speed === 'Standard' ? clockTime(g.lynch_time) : null,
    dawn: g.deadline_speed === 'Standard' ? clockTime(g.na_deadline) : null,
    dayMinutes: g.deadline_speed === 'Fast' ? lengthMinutes(g.day_length) : null,
    nightMinutes: g.deadline_speed === 'Fast' ? lengthMinutes(g.night_length) : null,
    gameDays: days ? WEEK.filter((d) => days[d] === 1) : null,
    maxPlayers: g.max_players,
    complex: g.complex,
    description: cleaned(g.description),
    winner: g.winner,
    autoVt: g.auto_vt,
    voteByAlias: g.vote_by_alias === 'Yes',
    aliases: g.alias_display,
    automodId: g.automod_id,
    seats: { total: g.seats_total, alive: g.seats_alive },
    posts: g.posts_total,
    nextScan: g.next_collect,
    lastCollected: g.last_collected,
    lastArticle: g.last_article,
    chatRooms: g.chat_rooms,
    moderators: g.moderators ?? [],
    subthreads: (g.subthreads ?? []).map((s) => ({ id: s.id, threadId: s.thread_id, title: s.title })),
    wolfys: g.wolfys ?? [],
    you: {
      canEdit: g.can_edit,
      canClose: g.can_close,
      isParticipant: g.is_participant,
      isCurrentPlayer: g.is_current_player,
      canUseChat: g.can_use_chat,
      hasSeat: g.my_seat,
      needToConfirm: g.need_to_confirm,
      canNote: g.can_note,
    },
  };
}

// ---------------------------------------------------------------------------
// The player table.

const SeatRow = z.object({
  seat_id: z.number(),
  holders: json(z.array(z.object({
    id: z.number(),
    name: z.string(),
    holder_number: z.number(),
    period: z.enum(['Day', 'Night']).nullable(),
    number: z.number().nullable(),
    posts: z.coerce.number(),
  })).nullable()),
  mine: flag,
  alias: z.string().nullable(),
  alias_color: z.string().nullable(),
  role_name: z.string().nullable(),
  role_type: z.string().nullable(),
  side: z.enum(['Good', 'Evil', 'Other']).nullable(),
  result_override: z.enum(['Won', 'Lost']).nullable(),
  automod_role_id: z.number().nullable(),
  mod_comment: z.string().nullable(),
  my_comment: z.string().nullable(),
  death_phase: z.enum(['', 'Alive', 'Day', 'Night']).nullable(),
  death_day: z.number().nullable(),
  need_replace: z.number().nullable(),
  need_to_confirm: z.number().nullable(),
  last_post_at: z.string().nullable(),
  missing: flag,
});

/** A game_seats row as a {@link GameSeat}. */
function seat(s: z.output<typeof SeatRow>): GameSeat {
  return {
    seatId: s.seat_id,
    holders: (s.holders ?? []).map((h) => ({
      id: h.id,
      name: h.name,
      holderNumber: h.holder_number,
      period: h.period,
      number: h.number,
      posts: h.posts,
    })),
    mine: s.mine,
    alias: s.alias,
    aliasColor: s.alias === null ? null : s.alias_color,
    roleName: s.role_name,
    roleType: s.role_type,
    side: s.side,
    resultOverride: s.result_override,
    automodRoleId: s.automod_role_id,
    modComment: cleaned(s.mod_comment),
    myComment: cleaned(s.my_comment),
    deathPhase: s.death_phase === '' ? null : s.death_phase,
    deathDay: s.death_day,
    needReplace: s.need_replace === 1,
    needToConfirm: s.need_to_confirm === 1,
    lastPostAt: s.last_post_at,
    missing: s.missing,
  };
}

/**
 * A game's player table, its guests and the thread's other posters (game_seats, game_guests, game_other_posters).
 *
 * @param auth - who is asking
 * @param gameId - the game
 * @returns the seats as the asker may see them, the guests and the non-players who posted, each with their post count
 * @throws ProcRefusal game_not_found when there is no such game; PermissionDenied when logged out
 */
export async function gameSeats(auth: RequestAuth, gameId: number): Promise<GameSeats> {
  await requireGame(auth, gameId);
  const [seats, guests, others] = await Promise.all([
    callProc(auth.account, 'game_seats', [requireUser(auth), gameId]),
    callProc(auth.account, 'game_guests', [gameId]),
    callProc(auth.account, 'game_other_posters', [gameId]),
  ]);
  return {
    seats: seats.map((row) => seat(SeatRow.parse(row))),
    guests: counted.parse(guests) satisfies PostCounted[],
    otherPosters: counted.parse(others) satisfies PostCounted[],
  };
}

// ---------------------------------------------------------------------------
// The vote log.

const VoteRow = z.object({
  id: z.number(),
  day: z.number(),
  article_id: z.number(),
  posted_at: z.string(),
  type: z.enum(['vote', 'unvote']),
  valid: flag,
  edited: flag,
  voter_id: z.number(),
  voter: z.string().nullable(),
  votee_id: z.number().nullable(),
  votee: z.string().nullable(),
  misc: z.string().nullable(),
});
const NonVoterRow = z.object({ day: z.number(), user_id: z.number(), name: z.string().nullable() });

/** A game's vote log by day, with who didn't vote (game_votes, game_non_voters). */
export async function gameVotes(auth: RequestAuth, gameId: number): Promise<GameVotes> {
  await requireGame(auth, gameId);
  const [votes, nonVoters] = await Promise.all([
    callProc(auth.account, 'game_votes', [gameId]),
    callProc(auth.account, 'game_non_voters', [gameId]),
  ]);
  const days = new Map<number, GameVotes['days'][number]>();
  const dayOf = (day: number) => {
    let d = days.get(day);
    if (!d) days.set(day, (d = { day, votes: [], notVoting: [] }));
    return d;
  };
  for (const row of votes) {
    const v = VoteRow.parse(row);
    const entry: VoteEntry = {
      id: v.id,
      type: v.type,
      valid: v.valid,
      edited: v.edited,
      voter: { id: v.voter_id, name: v.voter ?? '' },
      votee: v.votee_id === null ? null : { id: v.votee_id, name: v.votee ?? '' },
      misc: v.misc,
      postedAt: v.posted_at,
      articleId: v.article_id,
    };
    dayOf(v.day).votes.push(entry);
  }
  for (const row of nonVoters) {
    const n = NonVoterRow.parse(row);
    dayOf(n.day).notVoting.push({ id: n.user_id, name: n.name ?? '' });
  }
  const log = { days: [...days.values()].sort((a, b) => a.day - b.day) };
  return (await voteIdsHidden(auth, gameId)) ? votesWithoutIds(log) : log;
}

// ---------------------------------------------------------------------------
// The posts.

const PostRow = z.object({
  article_id: z.number(),
  user_id: z.number(),
  name: z.string(),
  posted_at: z.string(),
  text: z.string(),
  edits: z.coerce.number(),
  pregame: flag,
});

/**
 * One page of a game's collected posts, cleaned for showing (game_posts).
 * @param auth - The request's login.
 * @param gameId - The game.
 * @param q - Whose posts (all, players, or a user id), after which article, and how many.
 */
export async function gamePosts(
  auth: RequestAuth,
  gameId: number,
  q: { who: 'all' | 'players' | number; after?: number | undefined; limit: number },
): Promise<GamePosts> {
  await requireGame(auth, gameId);
  const mode = typeof q.who === 'number' ? 'user' : q.who;
  const userId = typeof q.who === 'number' ? q.who : null;
  const rows = await callProc(auth.account, 'game_posts', [gameId, mode, userId, q.after ?? 0, q.limit]);
  const posts = rows.map((row) => {
    const p = PostRow.parse(row);
    return {
      articleId: p.article_id,
      author: { id: p.user_id, name: p.name },
      postedAt: p.posted_at,
      html: postHtml(p.text),
      edits: p.edits,
      pregame: p.pregame,
    };
  });
  return { posts, next: posts.length === q.limit ? posts[posts.length - 1]!.articleId : null };
}

// ---------------------------------------------------------------------------
// The time zone chart.

const ZoneRow = z.object({ zone: z.string(), gmt: z.number(), description: z.string() });
const PersonZoneRow = z.object({ id: z.number(), name: z.string(), zone: z.string() });

/** The time zone chart of everyone with a zone (GET /api/timezones). */
export async function timezoneChart(auth: RequestAuth): Promise<TimezoneChart> {
  requireUser(auth);
  return zoneChart(auth, null);
}

/** The time zone chart of one game's people (GET /api/games/:id/timezones). */
export async function gameTimezoneChart(auth: RequestAuth, gameId: number): Promise<TimezoneChart> {
  await requireGame(auth, gameId);
  return zoneChart(auth, gameId);
}

/** The zones, and the people with a zone: one game's (gameId), or everyone's (null). */
async function zoneChart(auth: RequestAuth, gameId: number | null): Promise<TimezoneChart> {
  const [zones, people] = await Promise.all([
    callProc(auth.account, 'timezones_list', []),
    callProc(auth.account, 'timezone_people', [gameId]),
  ]);
  return { zones: z.array(ZoneRow).parse(zones), people: z.array(PersonZoneRow).parse(people) };
}

// ---------------------------------------------------------------------------
// The chat archive.

const RoomRow = z.object({
  id: z.number(),
  name: z.string(),
  member: flag,
  messages: z.coerce.number().nullable(),
  last_message_at: z.string().nullable(),
});

/** A game's chat rooms the logged-in user may read (game_chat_rooms). */
export async function gameChatRooms(auth: RequestAuth, gameId: number): Promise<GameChatRoom[]> {
  await requireGame(auth, gameId);
  const rows = await callProc(auth.account, 'game_chat_rooms', [requireUser(auth), gameId]);
  return rows.map((row) => {
    const r = RoomRow.parse(row);
    return { id: r.id, name: r.name, member: r.member, messages: r.messages, lastMessageAt: r.last_message_at };
  });
}
