// The game lists, as the API uses them (step 5.2): the front page, the lists
// by type, sign-ups, "my games", "My Stuff", active people and search. The
// rules are in SQL (sql/procedures/games/, sql/procedures/search/); this module
// calls them as the logged-in user (or the guest account) and turns their
// rows into the shapes of cassy-shared/api games.ts.

import type {
  ActivePeople,
  Front,
  FrontGame,
  FrontMarker,
  FrontSignup,
  GameHit,
  GameListItem,
  GameListType,
  ModeratedGame,
  MyGame,
  Person,
  PlayerHit,
  Signup,
} from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { orderStatus } from '../orders/rules.ts';
import { PermissionDenied } from '../permissions.ts';
import { apiTime, GAME_TZ, gameDeadline, timeSeconds, type DeadlineTimes, type DuskDays } from './deadlines.ts';
import { cardTally } from './tally.ts';
import { cardTallyWithoutIds, voteIdsHidden } from './voteIds.ts';

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
/** A JSON list of people ({id, name}); null becomes an empty list. */
const people = json(z.array(z.object({ id: z.number(), name: z.string() })).nullable()).transform((p): Person[] => p ?? []);
const complex = z.enum(['Newbie', 'Low', 'Medium', 'High', 'Extreme', 'Kima']);

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/** A TIME of day as the front page shows it: "18:00". */
export function clockTime(value: string | null): string | null {
  const m = value ? /^(\d+):(\d\d)/.exec(value) : null;
  return m ? `${m[1]!.padStart(2, '0')}:${m[2]}` : null;
}

/** A TIME length in whole minutes; null when not set or zero (as the old sign-up list). */
export function lengthMinutes(value: string | null): number | null {
  const seconds = timeSeconds(value);
  return seconds ? Math.floor(seconds / 60) : null;
}

// ---------------------------------------------------------------------------
// The front page.

const FrontGameRow = z.object({
  panel: z.enum(['fast', 'standard', 'ended']),
  id: z.number(),
  number: z.number().nullable(),
  thread_id: z.number().nullable(),
  title: z.string(),
  complex,
  phase: z.enum(['day', 'night']),
  day: z.number(),
  lynch_time: z.string().nullable(),
  na_deadline: z.string().nullable(),
  day_length: z.string().nullable(),
  night_length: z.string().nullable(),
  moderators: people,
  winner: z.enum(['', 'Evil', 'Good', 'Other']),
});

const SignupRow = z.object({
  panel: z.enum(['fast', 'standard', 'swf']),
  id: z.number(),
  thread_id: z.number().nullable(),
  title: z.string(),
  complex,
  swf: z.enum(['Yes', 'No']),
  start_date: z.string().nullable(),
  lynch_time: z.string().nullable(),
  na_deadline: z.string().nullable(),
  day_length: z.string().nullable(),
  night_length: z.string().nullable(),
  automod: flag,
  num_players: z.coerce.number(),
  max_players: z.number().nullable(),
  moderators: people,
});

/** The front page, the same for everyone (run as guest: nothing in it depends on who asks). */
export async function frontPage(): Promise<Front> {
  const [gameRows, signupRows] = await Promise.all([
    callProc('guest', 'front_games'),
    callProc('guest', 'games_signups'),
  ]);
  const games = gameRows.map((row) => FrontGameRow.parse(row));
  const game = (g: z.infer<typeof FrontGameRow>): FrontGame => ({
    id: g.id,
    number: g.number,
    threadId: g.thread_id,
    title: g.title,
    complex: g.complex,
    phase: g.phase,
    day: g.day,
    dusk: clockTime(g.lynch_time),
    dawn: clockTime(g.na_deadline),
    dayMinutes: lengthMinutes(g.day_length),
    nightMinutes: lengthMinutes(g.night_length),
    moderators: g.moderators,
    winner: g.winner === '' ? null : g.winner,
  });
  const signups = signupRows.map((row) => SignupRow.parse(row));
  const signup = (s: z.infer<typeof SignupRow>): FrontSignup => ({
    id: s.id,
    threadId: s.thread_id,
    title: s.title,
    complex: s.complex,
    whenFull: s.swf === 'Yes',
    startDate: s.start_date,
    dusk: clockTime(s.lynch_time),
    dawn: clockTime(s.na_deadline),
    dayMinutes: lengthMinutes(s.day_length),
    nightMinutes: lengthMinutes(s.night_length),
    automod: s.automod,
    players: s.num_players,
    maxPlayers: s.max_players,
    moderators: s.moderators,
  });
  return {
    inProgressFast: games.filter((g) => g.panel === 'fast').map(game),
    inProgressStandard: games.filter((g) => g.panel === 'standard').map(game),
    recentlyEnded: games.filter((g) => g.panel === 'ended').map(game),
    signupFast: signups.filter((s) => s.panel === 'fast').map(signup),
    signupStandard: signups.filter((s) => s.panel === 'standard').map(signup),
    signupWhenFull: signups.filter((s) => s.panel === 'swf').map(signup),
  };
}

/** Your markers on the front page's games. */
export async function frontMarkers(auth: RequestAuth): Promise<FrontMarker[]> {
  const rows = await callProc(auth.account, 'front_markers', [requireUser(auth)]);
  return rows.map((row) => {
    const m = z
      .object({
        game_id: z.number(),
        signed_up: flag,
        new_chat: flag,
        needs_replacement: flag,
        result: z.enum(['Won', 'Lost', 'Other', 'Unknown', 'Mod']).nullable(),
      })
      .parse(row);
    return {
      gameId: m.game_id,
      signedUp: m.signed_up,
      newChat: m.new_chat,
      needsReplacement: m.needs_replacement,
      result: m.result,
    };
  });
}

// ---------------------------------------------------------------------------
// The lists by type, and "My Stuff".

/** One of the lists the game counts (on the Fun Stats page) link to. */
export async function gameList(auth: RequestAuth, type: GameListType): Promise<GameListItem[]> {
  requireUser(auth);
  const rows = await callProc(auth.account, 'games_list', [type]);
  return rows.map((row) => {
    const g = z
      .object({
        id: z.number(),
        number: z.number().nullable(),
        thread_id: z.number().nullable(),
        title: z.string(),
        complex,
        status: z.string(),
        phase: z.enum(['day', 'night']),
        day: z.number(),
        winner: z.enum(['', 'Evil', 'Good', 'Other']),
        moderators: people,
      })
      .parse(row);
    return {
      id: g.id,
      number: g.number,
      threadId: g.thread_id,
      title: g.title,
      complex: g.complex,
      status: g.status,
      phase: g.phase,
      day: g.day,
      winner: g.winner === '' ? null : g.winner,
      moderators: g.moderators,
    };
  });
}

/** The games you moderate that haven't started. */
export async function moderatedGames(auth: RequestAuth): Promise<ModeratedGame[]> {
  const rows = await callProc(auth.account, 'games_moderated_by', [requireUser(auth)]);
  return rows.map((row) => {
    const g = z
      .object({
        id: z.number(),
        thread_id: z.number().nullable(),
        title: z.string(),
        status: z.enum(['Sign-up', 'Unknown']),
        start_date: z.string().nullable(),
      })
      .parse(row);
    return { id: g.id, threadId: g.thread_id, title: g.title, status: g.status, startDate: g.start_date };
  });
}

// ---------------------------------------------------------------------------
// Sign-ups.

/**
 * A Standard game's first dusk and dawn, as the old sign-up list worked them
 * out: dusk at its dusk time on the start date (today when it starts when
 * full or has no date), dawn at the first dawn time after it. The clock is
 * set, not seconds added, so days when the clocks change stay right.
 */
export function firstDuskDawn(
  startDate: string | null,
  whenFull: boolean,
  duskTime: string | null,
  dawnTime: string | null,
  now: Temporal.Instant,
): { dusk: string | null; dawn: string | null } {
  const duskSeconds = timeSeconds(duskTime);
  if (duskSeconds === null) return { dusk: null, dawn: null };
  const start = startDate ? Temporal.Instant.from(startDate).toZonedDateTimeISO(GAME_TZ) : null;
  const day = (whenFull || !start ? now.toZonedDateTimeISO(GAME_TZ) : start).toPlainDate();
  const dusk = clockOn(day, duskSeconds);
  const dawnSeconds = timeSeconds(dawnTime);
  if (dawnSeconds === null) return { dusk: apiTime(dusk), dawn: null };
  let dawn = clockOn(day, dawnSeconds);
  while (Temporal.ZonedDateTime.compare(dawn, dusk) <= 0) dawn = dawn.add({ days: 1 });
  return { dusk: apiTime(dusk), dawn: apiTime(dawn) };
}

/** `seconds` after midnight on `day` (24 hours or more rolls onto later days), in BGG time. */
function clockOn(day: Temporal.PlainDate, seconds: number): Temporal.ZonedDateTime {
  const rest = seconds % 86400;
  return day
    .add({ days: Math.floor(seconds / 86400) })
    .toZonedDateTime({ timeZone: GAME_TZ, plainTime: new Temporal.PlainTime(Math.floor(rest / 3600), Math.floor((rest % 3600) / 60), rest % 60) });
}

/** Every game in Sign-up, for the apps' sign-up list. */
export async function signupList(auth: RequestAuth, now: Temporal.Instant = Temporal.Now.instant()): Promise<Signup[]> {
  const rows = await callProc(auth.account, 'signups_list', [requireUser(auth)]);
  return rows.map((row) => {
    const g = z
      .object({
        id: z.number(),
        thread_id: z.number().nullable(),
        title: z.string(),
        complex,
        swf: z.enum(['Yes', 'No']),
        start_date: z.string().nullable(),
        full_since: z.string().nullable(),
        max_players: z.number().nullable(),
        automod: flag,
        deadline_speed: z.enum(['Standard', 'Fast']),
        lynch_time: z.string().nullable(),
        na_deadline: z.string().nullable(),
        day_length: z.string().nullable(),
        night_length: z.string().nullable(),
        signed: z.coerce.number(),
        i_am_in: flag,
        stale_reason: z.enum(['date', 'full', 'open']).nullable(),
        moderators: people,
      })
      .parse(row);
    const fast = g.deadline_speed === 'Fast';
    const first = fast ? { dusk: null, dawn: null } : firstDuskDawn(g.start_date, g.swf === 'Yes', g.lynch_time, g.na_deadline, now);
    return {
      id: g.id,
      threadId: g.thread_id,
      title: g.title,
      complex: g.complex,
      moderators: g.moderators,
      signed: g.signed,
      maxPlayers: g.max_players,
      startDate: g.start_date,
      whenFull: g.swf === 'Yes',
      fullSince: g.full_since,
      iAmIn: g.i_am_in,
      automod: g.automod,
      speed: g.deadline_speed,
      dusk: first.dusk,
      dawn: first.dawn,
      dayMinutes: fast ? lengthMinutes(g.day_length) : null,
      nightMinutes: fast ? lengthMinutes(g.night_length) : null,
      staleReason: g.stale_reason,
    };
  });
}

// ---------------------------------------------------------------------------
// "My games": the apps' game cards.

const Days = z.object({
  mon: z.coerce.number(),
  tue: z.coerce.number(),
  wed: z.coerce.number(),
  thu: z.coerce.number(),
  fri: z.coerce.number(),
  sat: z.coerce.number(),
  sun: z.coerce.number(),
});
const Times = {
  deadline_speed: z.string().nullable(),
  lynch_time: z.string().nullable(),
  na_deadline: z.string().nullable(),
  day_length: z.string().nullable(),
  night_length: z.string().nullable(),
  automod_nextdeadline: z.string().nullable(),
  automod_phase_change: z.string().nullable(),
};

/** The running games where you hold a living seat, with the next deadline and your order state. */
export async function myGames(auth: RequestAuth, now: Temporal.Instant = Temporal.Now.instant()): Promise<MyGame[]> {
  const [rows, orders] = await Promise.all([callProc(auth.account, 'games_for_player', [requireUser(auth)]), orderStatus(auth)]);
  const byGame = new Map(orders.map((o) => [o.gameId, o]));
  return Promise.all(rows.map(async (row): Promise<MyGame> => {
    const g = z
      .object({
        id: z.number(),
        number: z.number().nullable(),
        title: z.string(),
        thread_id: z.number().nullable(),
        phase: z.enum(['day', 'night']),
        day: z.number(),
        auto_vt: z.enum(['No', 'lhv', 'lhlv']),
        parent_title: z.string().nullable(),
        ...Times,
        dusk_days: json(Days.nullable()),
        parent_times: json(z.object({ ...Times, dusk_days: json(Days.nullable()) }).nullable()),
        moderators: people,
      })
      .parse(row);
    const own: DeadlineTimes = { ...g, phase: g.phase };
    const parent = g.parent_times ? { times: { ...g.parent_times, phase: g.phase }, days: g.parent_times.dusk_days as DuskDays | null } : null;
    const o = byGame.get(g.id);
    return {
      id: g.id,
      number: g.number,
      title: g.title,
      parentTitle: g.parent_title,
      threadId: g.thread_id,
      moderators: g.moderators,
      phase: g.phase,
      day: g.day,
      nextDeadline: apiTime(gameDeadline(own, g.dusk_days as DuskDays | null, parent, now)),
      autoVt: g.auto_vt,
      orders: o && o.actionCount > 0 ? { actionCount: o.actionCount, orderCount: o.orderCount, locked: o.locked, alive: o.alive } : null,
      tally: await cardTallyFor(auth, g.id, g.auto_vt, g.day),
    };
  }));
}

// ---------------------------------------------------------------------------
// Active people and search (public).

/** Who is playing or moderating a running game now. */
export async function activePeople(auth: RequestAuth): Promise<ActivePeople> {
  const rows = (await callProc(auth.account, 'active_people')).map((row) =>
    z.object({ kind: z.enum(['player', 'moderator']), id: z.number(), name: z.string() }).parse(row),
  );
  return {
    players: rows.filter((r) => r.kind === 'player').map((r) => ({ id: r.id, name: r.name })),
    moderators: rows.filter((r) => r.kind === 'moderator').map((r) => ({ id: r.id, name: r.name })),
  };
}

/** Player names starting with `text`. */
export async function searchPlayers(auth: RequestAuth, text: string): Promise<PlayerHit[]> {
  const rows = await callProc(auth.account, 'search_players', [text]);
  return rows.map((row) => z.object({ id: z.number(), name: z.string() }).parse(row));
}

/** Games whose title holds `text`, or with that number. */
export async function searchGames(auth: RequestAuth, text: string): Promise<GameHit[]> {
  const rows = await callProc(auth.account, 'search_games', [text]);
  return rows.map((row) => {
    const g = z
      .object({ id: z.number(), number: z.number().nullable(), title: z.string(), thread_id: z.number().nullable(), status: z.string() })
      .parse(row);
    return { id: g.id, number: g.number, title: g.title, threadId: g.thread_id, status: g.status };
  });
}

/** Today's card tally for this viewer, user ids left out where aliases must hide them. */
async function cardTallyFor(auth: RequestAuth, gameId: number, autoVt: string, day: number) {
  const card = await cardTally(auth.account, gameId, autoVt, day, requireUser(auth));
  return card && (await voteIdsHidden(auth, gameId)) ? cardTallyWithoutIds(card) : card;
}
