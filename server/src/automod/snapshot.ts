// An automod game as the engine reads it: procedure am_game_snapshot's row,
// checked and turned into the rules' model (rules/model.ts). Times are read
// as US Central (storedDateTime).

import { ATTRIBUTES, parsePlayerSets, type Attribute } from 'cassy-shared/automod';
import { z } from 'zod';
import { storedDateTime, timeSeconds } from '../games/deadlines.ts';
import type { RuleOrder, RuleSeat, RuleTemplate } from './rules/model.ts';
import { apiRole, RoleRow } from './templates.ts';

const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
const bool = z.union([z.boolean(), z.number(), z.string()]).transform((v) => v === true || Number(v) === 1);
const num = z.coerce.number();
const text = z.string().nullable();

/** The automod states of a game (Games.automod_state), in the order a game moves through them. */
export const AM_STATES = ['signup', 'night0', 'night', 'dawn_wait', 'day', 'dusk_wait', 'daykill_wait', 'finished'] as const;
/** One automod state: see {@link AM_STATES}. */
export type AmState = (typeof AM_STATES)[number];

const SeatRow = z.object({
  id: num,
  userId: num,
  name: z.string(),
  heldSince: text,
  alive: bool,
  roleId: num.nullable(),
  promotedId: num.nullable(),
  attributes: z.string(),
  toughLives: num,
  locked: bool,
  needToConfirm: bool,
  checkedAt: text,
  needReplace: bool,
  modchat: num.nullable(),
  lastPost: text,
});

const OrderRow = z.object({ seatId: num, action: z.string(), targetSeat: num.nullable(), day: num, at: z.string(), id: num });

/** am_game_snapshot's row as the database sends it (JSON columns as text or parsed; dates in Central time). */
export const SnapshotRow = z.object({
  id: num,
  title: z.string(),
  thread_id: num.nullable(),
  status: z.string(),
  phase: z.enum(['day', 'night']),
  day: num,
  state: z.enum(AM_STATES),
  max_players: num.nullable(),
  deadline_speed: z.enum(['Standard', 'Fast']),
  lynch_time: text,
  na_deadline: text,
  day_length: text,
  night_length: text,
  weekends: bool,
  made_at: text,
  phase_at: text,
  deadline: text,
  start_date: text,
  auto_vt: z.enum(['No', 'lhv', 'lhlv']),
  votes_scanned_to: num.nullable(),
  collected_at: text,
  wait_id: num.nullable(),
  wait_sent_at: text,
  wait_post_id: num.nullable(),
  wait_failed: bool.nullable(),
  template_id: num,
  player_sets: z.string(),
  players: num,
  role_reveal: bool,
  random_n0: bool,
  priest: z.enum(['none', 'choose', 'daykill', 'all', 'passive']),
  random_tinker: bool,
  random_whitehat: bool,
  roles: json(z.array(RoleRow)),
  seats: json(z.array(SeatRow)),
  orders: json(z.array(OrderRow)),
  rooms: json(z.array(z.object({ id: num, name: z.string() }))),
});
/** am_game_snapshot's row, checked: see {@link SnapshotRow}. */
export type SnapshotRow = z.infer<typeof SnapshotRow>;

/** A seat, with what the sign-up and activity checks read. */
export interface SnapSeat extends RuleSeat {
  /** When its current holder took the seat (Players.started_at), or null. */
  heldSince: Temporal.Instant | null;
  /** Asked to confirm and hasn't (Seats.need_to_confirm). */
  needToConfirm: boolean;
  /** When it last joined, confirmed or was asked (Seats.signup_checked_at). */
  checkedAt: Temporal.Instant | null;
  /** A replacement has been asked for already. */
  needReplace: boolean;
  /** Its moderator chat room (Seats.modchat_id), or null. */
  modchat: number | null;
  /** When its holder last posted in the thread, or null. */
  lastPost: Temporal.Instant | null;
}

/** An automod game as the engine reads it: {@link SnapshotRow} with typed times and the template in the rules' shape. */
export interface GameSnapshot {
  /** Games.id. */
  id: number;
  title: string;
  /** The BGG thread, or null. */
  threadId: number | null;
  /** Games.status (Sign-up, In Progress, Finished, Canceled). */
  status: string;
  phase: 'day' | 'night';
  day: number;
  state: AmState;
  /** The players the game is for (Games.max_players). */
  maxPlayers: number;
  speed: 'Standard' | 'Fast';
  /** The day kill (dusk) time of day, in seconds after midnight Central (Games.lynch_time). */
  dayKillAt: number;
  /** The nightfall (dawn) time of day, in seconds after midnight Central (Games.na_deadline). */
  nightAt: number;
  /** A Fast game's day length, in seconds. */
  dayLength: number;
  /** A Fast game's night length, in seconds. */
  nightLength: number;
  /** Deadlines may fall on Saturday and Sunday (Games.automod_weekend). */
  weekends: boolean;
  /** When the last dawn was made (Games.automod_timestamp). */
  madeAt: Temporal.Instant | null;
  /** The next phase change (Games.automod_nextdeadline), Central time. */
  deadline: Temporal.ZonedDateTime | null;
  /** When a game in sign-up may start (Games.start_date). */
  startAt: Temporal.ZonedDateTime | null;
  /** The day kill's tie break (Games.auto_vt). */
  tieBreak: 'lhv' | 'lhlv';
  /** The last post the vote scanner has read. */
  votesScannedTo: number | null;
  /** When the collector last read the thread. */
  collectedAt: Temporal.Instant | null;
  /** The post the game waits for. */
  wait: { id: number; sentAt: Temporal.Instant | null; postId: number | null; failed: boolean } | null;
  template: RuleTemplate;
  seats: SnapSeat[];
  orders: RuleOrder[];
  rooms: { id: number; name: string }[];
}

const instant = (value: string | null): Temporal.Instant | null => storedDateTime(value)?.toInstant() ?? null;

/**
 * A seat's attributes from their stored list.
 *
 * @param value - Seats.automod_attributes ("Tough,Brutal")
 * @returns the known attributes, others dropped
 */
function attributes(value: string): Attribute[] {
  return value
    .split(',')
    .map((a) => a.trim())
    .filter((a): a is Attribute => (ATTRIBUTES as readonly string[]).includes(a));
}

/**
 * Checks am_game_snapshot's row and turns it into the engine's shape.
 *
 * @param row - the row as callProc returned it
 * @returns the game's snapshot
 * @throws ZodError when the row isn't the expected shape
 */
export function parseSnapshot(row: unknown): GameSnapshot {
  const r = SnapshotRow.parse(row);
  return {
    id: r.id,
    title: r.title,
    threadId: r.thread_id,
    status: r.status,
    phase: r.phase,
    day: r.day,
    state: r.state,
    maxPlayers: r.max_players ?? r.players,
    speed: r.deadline_speed,
    dayKillAt: timeSeconds(r.lynch_time) ?? 0,
    nightAt: timeSeconds(r.na_deadline) ?? 0,
    dayLength: timeSeconds(r.day_length) ?? 0,
    nightLength: timeSeconds(r.night_length) ?? 0,
    weekends: r.weekends,
    madeAt: instant(r.made_at),
    deadline: storedDateTime(r.deadline),
    startAt: storedDateTime(r.start_date),
    tieBreak: r.auto_vt === 'lhv' ? 'lhv' : 'lhlv',
    votesScannedTo: r.votes_scanned_to,
    collectedAt: instant(r.collected_at),
    wait: r.wait_id === null ? null : { id: r.wait_id, sentAt: instant(r.wait_sent_at), postId: r.wait_post_id, failed: r.wait_failed === true },
    template: {
      players: r.players,
      playerSets: parsePlayerSets(r.player_sets),
      roleReveal: r.role_reveal,
      randomN0: r.random_n0,
      priest: r.priest,
      randomTinker: r.random_tinker,
      randomWhiteHat: r.random_whitehat,
      roles: r.roles.map((x) => {
        const { usedByGames: _used, ...role } = apiRole(x);
        return role;
      }),
    },
    seats: r.seats.map((s) => ({
      id: s.id,
      userId: s.userId,
      name: s.name,
      alive: s.alive,
      roleId: s.roleId,
      promotedId: s.promotedId,
      attributes: attributes(s.attributes),
      toughLives: s.toughLives,
      locked: s.locked,
      heldSince: instant(s.heldSince),
      needToConfirm: s.needToConfirm,
      checkedAt: instant(s.checkedAt),
      needReplace: s.needReplace,
      modchat: s.modchat,
      lastPost: instant(s.lastPost),
    })),
    orders: r.orders.map((o) => ({
      seatId: o.seatId,
      action: o.action,
      targetSeat: o.targetSeat,
      day: o.day,
      // The snapshot lists them oldest first (by time, then row), and the
      // rules take the later of two with the same time.
      at: instant(o.at)?.epochMilliseconds ?? 0,
    })),
    rooms: r.rooms,
  };
}
