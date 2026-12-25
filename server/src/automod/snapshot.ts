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

export const AM_STATES = ['signup', 'night0', 'night', 'dawn_wait', 'day', 'dusk_wait', 'daykill_wait', 'finished'] as const;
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

/** A seat, with what the sign-up and activity checks read. */
export interface SnapSeat extends RuleSeat {
  heldSince: Temporal.Instant | null;
  needToConfirm: boolean;
  checkedAt: Temporal.Instant | null;
  needReplace: boolean;
  modchat: number | null;
  lastPost: Temporal.Instant | null;
}

export interface GameSnapshot {
  id: number;
  title: string;
  threadId: number | null;
  status: string;
  phase: 'day' | 'night';
  day: number;
  state: AmState;
  maxPlayers: number;
  speed: 'Standard' | 'Fast';
  dayKillAt: number;
  nightAt: number;
  dayLength: number;
  nightLength: number;
  weekends: boolean;
  madeAt: Temporal.Instant | null;
  deadline: Temporal.ZonedDateTime | null;
  startAt: Temporal.ZonedDateTime | null;
  tieBreak: 'lhv' | 'lhlv';
  votesScannedTo: number | null;
  collectedAt: Temporal.Instant | null;
  /** The post the game waits for. */
  wait: { id: number; sentAt: Temporal.Instant | null; postId: number | null; failed: boolean } | null;
  template: RuleTemplate;
  seats: SnapSeat[];
  orders: RuleOrder[];
  rooms: { id: number; name: string }[];
}

const instant = (value: string | null): Temporal.Instant | null => storedDateTime(value)?.toInstant() ?? null;

function attributes(value: string): Attribute[] {
  return value
    .split(',')
    .map((a) => a.trim())
    .filter((a): a is Attribute => (ATTRIBUTES as readonly string[]).includes(a));
}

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
