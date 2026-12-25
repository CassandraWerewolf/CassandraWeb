// Moderator tools, part one (step 5.5a): a game's life and settings. Each
// change is one procedure; who may make it is decided in SQL (the procedures
// call game_lock_for_edit). Node shapes the values: UTC times become BGG time
// (the database's zone), clock times and lengths become TIME values,
// descriptions are cleaned.

import type { GameCreate, GameDates, GameDeadlines, GameDetails, GameEdit, GameSchedule, GameSettings, VoteCounter } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';
import { cleanedText } from '../players/pages.ts';
import { GAME_TZ } from './deadlines.ts';
import { clockTime, lengthMinutes } from './lists.ts';

type Ok = { ok: true };
const OK: Ok = { ok: true };

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/** A UTC time from the API as the database keeps it: BGG time, "2026-12-24 18:00:00". */
export function dbDateTime(iso: string | null): string | null {
  if (iso === null) return null;
  const local = Temporal.Instant.from(iso).toZonedDateTimeISO(GAME_TZ).toPlainDateTime();
  return local.toString({ smallestUnit: 'second' }).replace('T', ' ');
}

/** "18:00" → "18:00:00". */
export function dbClock(clock: string | null): string | null {
  return clock === null ? null : `${clock}:00`;
}

/** Minutes as a TIME length: 90 → "1:30:00", 1500 → "25:00:00". */
export function dbLength(minutes: number | null): string | null {
  if (minutes === null) return null;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:00`;
}

/** The deadline parameters every procedure takes: speed, dusk, dawn, day length, night length. */
export function deadlineParams(d: GameDeadlines): [string, string | null, string | null, string | null, string | null] {
  return d.speed === 'Standard'
    ? ['Standard', dbClock(d.dusk), dbClock(d.dawn), null, null]
    : ['Fast', null, null, dbLength(d.dayMinutes), dbLength(d.nightMinutes)];
}

const idRow = z.object({ id: z.coerce.number() });

// The requests as the routes hand them over (checked, titles trimmed).
type CreateInput = z.output<typeof GameCreate>;
type ScheduleInput = z.output<typeof GameSchedule>;
type DetailsInput = z.output<typeof GameDetails>;

/** A new game's fields as game_create and game_open_signup take them: the description cleaned, times in BGG time. */
function createParams(g: CreateInput) {
  return [
    g.title,
    g.threadId,
    cleanedText(g.description),
    g.startsWhenFull ? 1 : 0,
    g.startsWhenFull ? null : dbDateTime(g.start),
    g.approxLength,
    g.maxPlayers,
    g.complexity,
    ...deadlineParams(g.deadlines),
  ];
}


/**
 * Creates a game in Sign-up, moderated by the logged-in user (game_create).
 * @returns The new game's id.
 * @throws ProcRefusal when SQL refuses.
 */
export async function createGame(auth: RequestAuth, g: CreateInput): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'game_create', [requireUser(auth), ...createParams(g)]);
  return idRow.parse(rows[0]);
}

/**
 * Puts a game on the calendar, before it has a thread (game_schedule).
 * @returns The new game's id.
 */
export async function scheduleGame(auth: RequestAuth, g: ScheduleInput): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'game_schedule', [requireUser(auth), g.title, dbDateTime(g.start), cleanedText(g.description), g.approxLength]);
  return idRow.parse(rows[0]);
}

/** Changes a Scheduled game's title, start, description and length (game_schedule_set). */
export async function setSchedule(auth: RequestAuth, gameId: number, g: ScheduleInput): Promise<Ok> {
  await callProc(auth.account, 'game_schedule_set', [requireUser(auth), gameId, g.title, dbDateTime(g.start), cleanedText(g.description), g.approxLength]);
  return OK;
}

/** Gives a Scheduled game its thread and opens it for sign-ups (game_open_signup). */
export async function openSignup(auth: RequestAuth, gameId: number, g: CreateInput): Promise<Ok> {
  await callProc(auth.account, 'game_open_signup', [requireUser(auth), gameId, ...createParams(g)]);
  return OK;
}

/**
 * Cancels a game in Sign-up, for good (game_cancel).
 * @returns canceled: false when it already was.
 */
export async function cancelGame(auth: RequestAuth, gameId: number): Promise<{ canceled: boolean }> {
  const rows = await callProc(auth.account, 'game_cancel', [requireUser(auth), gameId]);
  return { canceled: z.object({ canceled: z.coerce.number() }).parse(rows[0]).canceled === 1 };
}

/**
 * Deletes a game that hasn't started, with its sub-threads (game_delete).
 * @returns How many game rows were deleted.
 */
export async function deleteGame(auth: RequestAuth, gameId: number): Promise<{ deleted: number }> {
  const rows = await callProc(auth.account, 'game_delete', [requireUser(auth), gameId]);
  return { deleted: z.object({ games_deleted: z.coerce.number() }).parse(rows[0]).games_deleted };
}

/**
 * Changes a game's title, description, thread, player limit or complexity; only the fields given change (game_set_details).
 */
export async function setDetails(auth: RequestAuth, gameId: number, d: DetailsInput): Promise<Ok> {
  const has = (k: keyof DetailsInput) => (k in d ? 1 : 0);
  await callProc(auth.account, 'game_set_details', [
    requireUser(auth),
    gameId,
    has('title'),
    d.title ?? null,
    has('description'),
    d.description === undefined ? null : cleanedText(d.description),
    has('threadId'),
    d.threadId ?? null,
    has('maxPlayers'),
    d.maxPlayers ?? null,
    has('complexity'),
    d.complexity ?? null,
  ]);
  return OK;
}

/** Changes a game's start, end and starts-when-full (game_set_dates). */
export async function setDates(auth: RequestAuth, gameId: number, d: GameDates): Promise<Ok> {
  await callProc(auth.account, 'game_set_dates', [requireUser(auth), gameId, dbDateTime(d.start), dbDateTime(d.end), d.startsWhenFull ? 1 : 0]);
  return OK;
}

/** Changes a game's dusk and dawn, or day and night lengths (game_set_deadlines). */
export async function setDeadlines(auth: RequestAuth, gameId: number, d: GameDeadlines): Promise<Ok> {
  await callProc(auth.account, 'game_set_deadlines', [requireUser(auth), gameId, ...deadlineParams(d)]);
  return OK;
}

/** Changes a game's status, phase and day (game_set_status). */
export async function setStatus(auth: RequestAuth, gameId: number, s: { status: string; phase: string; day: number }): Promise<Ok> {
  await callProc(auth.account, 'game_set_status', [requireUser(auth), gameId, s.status, s.phase, s.day]);
  return OK;
}

/** Closes an abandoned game: In Progress to Finished (game_close; level 1 only). */
export async function closeGame(auth: RequestAuth, gameId: number): Promise<Ok> {
  await callProc(auth.account, 'game_close', [requireUser(auth), gameId]);
  return OK;
}

/** Sets a game's winning side, or null (game_set_winner). */
export async function setWinner(auth: RequestAuth, gameId: number, winner: string | null): Promise<Ok> {
  await callProc(auth.account, 'game_set_winner', [requireUser(auth), gameId, winner]);
  return OK;
}

/** Sets a game's moderators (game_set_moderators). */
export async function setModerators(auth: RequestAuth, gameId: number, userIds: readonly number[]): Promise<Ok> {
  await callProc(auth.account, 'game_set_moderators', [requireUser(auth), gameId, JSON.stringify(userIds)]);
  return OK;
}

/**
 * Adds a sub-thread to a game (game_subthread_add).
 * @returns The sub-thread's game row id.
 */
export async function addSubthread(auth: RequestAuth, gameId: number, threadId: number): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'game_subthread_add', [requireUser(auth), gameId, threadId]);
  return idRow.parse(rows[0]);
}

/** Removes a sub-thread from a game (game_subthread_delete). */
export async function deleteSubthread(auth: RequestAuth, gameId: number, subId: number): Promise<Ok> {
  await callProc(auth.account, 'game_subthread_delete', [requireUser(auth), gameId, subId]);
  return OK;
}

/** Changes a game's alias, missing-player and dawn chat reset settings (game_set_settings). */
export async function setSettings(auth: RequestAuth, gameId: number, s: GameSettings): Promise<Ok> {
  await callProc(auth.account, 'game_set_settings', [
    requireUser(auth),
    gameId,
    s.aliasDisplay,
    s.voteByAlias ? 1 : 0,
    s.physByAlias ? 1 : 0,
    s.missingHours,
    s.dawnChatReset ? 1 : 0,
  ]);
  return OK;
}

/** Changes Cassandra's vote counter for a game (game_set_vote_counter). */
export async function setVoteCounter(auth: RequestAuth, gameId: number, v: VoteCounter): Promise<Ok> {
  await callProc(auth.account, 'game_set_vote_counter', [requireUser(auth), gameId, v.mode, v.nightfall ? 1 : 0, v.noKill ? 1 : 0]);
  return OK;
}

/**
 * Asks Cassandra to read the game's thread in the collector's next round and post the vote tally there (game_vote_tally_recount).
 *
 * @param auth - The logged-in user; only the game's own moderators may.
 * @param gameId - The game, In Progress with the vote counter on.
 * @returns `{ok: true}`.
 * @throws A refusal: moderators_only, not_in_progress, vote_counter_off or recount_wait (one a minute per game).
 */
export async function recountVotes(auth: RequestAuth, gameId: number): Promise<Ok> {
  await callProc(auth.account, 'game_vote_tally_recount', [requireUser(auth), gameId]);
  return OK;
}

// ---------------------------------------------------------------------------
// The edit forms' data.

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
/** A Yes/No column as a boolean. */
const yes = z.enum(['Yes', 'No']).transform((v) => v === 'Yes');
/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);

const EditRow = z.object({
  id: z.number(),
  title: z.string(),
  status: z.enum(['Finished', 'In Progress', 'Sign-up', 'Scheduled', 'Sub-Thread', 'Unknown', 'Canceled']),
  parent_game_id: z.number().nullable(),
  thread_id: z.number().nullable(),
  phase: z.enum(['day', 'night']),
  day: z.number(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  swf: yes,
  aprox_length: z.number().nullable(),
  max_players: z.number().nullable(),
  complex: z.enum(['Newbie', 'Low', 'Medium', 'High', 'Extreme', 'Kima']),
  description: z.string().nullable(),
  deadline_speed: z.enum(['Standard', 'Fast']),
  lynch_time: z.string().nullable(),
  na_deadline: z.string().nullable(),
  day_length: z.string().nullable(),
  night_length: z.string().nullable(),
  winner: z.enum(['Evil', 'Good', 'Other']).nullable(),
  alias_display: z.enum(['None', 'Private', 'Public']),
  vote_by_alias: yes,
  phys_by_alias: yes,
  missing_hr: z.number().nullable(),
  dawn_chat_reset: yes,
  auto_vt: z.enum(['No', 'lhv', 'lhlv']),
  allow_nightfall: yes,
  allow_nolynch: yes,
  moderators: json(z.array(z.object({ id: z.number(), name: z.string() })).nullable()),
  is_moderator: flag,
  can_close: flag,
});

/**
 * Everything the edit forms show, for the game's editors (game_edit_view).
 * @throws ProcRefusal when SQL refuses (not an editor, or no such game).
 */
export async function gameEdit(auth: RequestAuth, gameId: number): Promise<GameEdit> {
  const g = EditRow.parse((await callProc(auth.account, 'game_edit_view', [requireUser(auth), gameId]))[0]);
  return {
    id: g.id,
    title: g.title,
    status: g.status,
    parentId: g.parent_game_id,
    threadId: g.thread_id,
    phase: g.phase,
    day: g.day,
    start: g.start_date,
    end: g.end_date,
    startsWhenFull: g.swf,
    approxLength: g.aprox_length,
    maxPlayers: g.max_players,
    complexity: g.complex,
    description: cleanedText(g.description),
    speed: g.deadline_speed,
    dusk: clockTime(g.lynch_time),
    dawn: clockTime(g.na_deadline),
    dayMinutes: lengthMinutes(g.day_length),
    nightMinutes: lengthMinutes(g.night_length),
    winner: g.winner,
    settings: {
      aliasDisplay: g.alias_display,
      voteByAlias: g.vote_by_alias,
      physByAlias: g.phys_by_alias,
      missingHours: g.missing_hr,
      dawnChatReset: g.dawn_chat_reset,
    },
    voteCounter: { mode: g.auto_vt, nightfall: g.allow_nightfall, noKill: g.allow_nolynch },
    moderators: g.moderators ?? [],
    you: { isModerator: g.is_moderator, canClose: g.can_close },
  };
}

