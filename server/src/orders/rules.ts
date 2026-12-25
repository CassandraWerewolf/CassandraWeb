// The game order rules, as the API uses them. The rules live in SQL
// (sql/procedures/orders/, ported from werewolf/php/game_orders.php, the order
// summary and logs in werewolf/game_chat_functions.php, and
// werewolf/game_order_assistant.php). This module calls them as the logged-in
// user (from the auth hook, never an id the browser sent) and checks their
// answers' shapes.
//
// Orders belong to the seat (Todd, 2026-12-24): a replacement sees and can
// cancel what the seat ordered today, and the history shows each order with
// who typed it.
//
// A refusal comes back as ProcRefusal with one of OrderRefusal (403 or 400
// with the reason; ORDER_REFUSAL_TEXT has the words for people), or
// 'not_allowed' (not an editor of the game), 'bad_seat' or 'bad_setup' from
// the moderator's setup. The endpoints arrive in phase 5.

import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';

/** Why an order was refused; ORDER_REFUSAL_TEXT has the words for people. */
export const OrderRefusal = z.enum([
  'no_seat',
  'dead',
  'locked',
  'bad_action',
  'nothing_to_cancel',
  'bad_target',
  'daykill_at_night',
  'target_required',
  'bad_text',
  'text_too_long',
  'bad_room',
]);
/** Why an order was refused. */
export type OrderRefusal = z.infer<typeof OrderRefusal>;

/** Why an order was refused, for people (from werewolf/php/game_orders.php ORDER_REFUSALS). */
export const ORDER_REFUSAL_TEXT: Record<OrderRefusal, string> = {
  no_seat: "You aren't playing in this game.",
  dead: "Dead players can't send game orders.",
  locked: 'Your game actions are locked. Unlock them to make changes.',
  bad_action: "That action isn't one of yours.",
  nothing_to_cancel: 'There is no order for that action to cancel today.',
  bad_target: "That player can't be the target of this action.",
  daykill_at_night: "It's night now: choose the player by name, not today's day kill victim.",
  target_required: 'Choose a target.',
  bad_text: "This action doesn't take a note.",
  text_too_long: 'The note can be at most 255 characters.',
  bad_room: "Orders can't be posted to that room.",
};

/** The longest note an order keeps, in characters (after cleaning). */
export const ORDER_NOTE_MAX = 255;

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
const time = z.string();
const TargetType = z.enum(['none', 'alive', 'dead', 'all']);
/** Whom an action may target: nobody, living players, dead players, or anyone. */
export type OrderTargetType = z.infer<typeof TargetType>;
/** A JSON list of strings (text, or already parsed). */
const stringList = z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.array(z.string())]).pipe(z.array(z.string()));

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to use game orders.');
  return auth.user.id;
}

/** Your order form's settings today (order_view). */
export interface OrderView {
  day: number;
  phase: 'day' | 'night';
  /** Your actions, as the form offers them. */
  actions: string[];
  targetType: OrderTargetType;
  noteAllowed: boolean;
  /** Your order group: its members see each other's orders. */
  groupName: string | null;
  locked: boolean;
  alive: boolean;
}

/** Your order form in a game. Refuses (ProcRefusal no_seat) unless you hold a seat in it now and it is In Progress. */
export async function orderView(auth: RequestAuth, gameId: number): Promise<OrderView> {
  const rows = await callProc(auth.account, 'order_view', [requireUser(auth), gameId]);
  const v = z
    .object({
      day: z.number(),
      phase: z.enum(['day', 'night']),
      actions: stringList,
      target_type: TargetType,
      note_allowed: flag,
      group_name: z.string().nullable(),
      locked: flag,
      alive: flag,
    })
    .parse(rows[0]);
  return {
    day: v.day,
    phase: v.phase,
    actions: v.actions,
    targetType: v.target_type,
    noteAllowed: v.note_allowed,
    groupName: v.group_name,
    locked: v.locked,
    alive: v.alive,
  };
}

/** A choice in the order form's target list. */
export interface OrderTarget {
  /** A person; null for today's day kill victim. */
  targetId: number | null;
  daykill: boolean;
  name: string;
  status: 'Living' | 'Dead' | 'Day kill';
}

/** Who your orders can target, in the form's order. */
export async function orderTargets(auth: RequestAuth, gameId: number): Promise<OrderTarget[]> {
  const rows = await callProc(auth.account, 'order_targets', [requireUser(auth), gameId]);
  return rows.map((row) => {
    const t = z
      .object({ target_id: z.number().nullable(), daykill: flag, name: z.string(), status: z.enum(['Living', 'Dead', 'Day kill']) })
      .parse(row);
    return { targetId: t.target_id, daykill: t.daykill, name: t.name, status: t.status };
  });
}

/** A chat room the order may also be posted to. */
export interface OrderRoom {
  roomId: number;
  name: string;
  /** Ticked at first ("Mod chat -" rooms). */
  defaultOn: boolean;
}

/** The rooms an order can be posted to now. */
export async function orderRooms(auth: RequestAuth, gameId: number): Promise<OrderRoom[]> {
  const rows = await callProc(auth.account, 'order_rooms', [requireUser(auth), gameId]);
  return rows.map((row) => {
    const r = z.object({ room_id: z.number(), name: z.string(), default_on: flag }).parse(row);
    return { roomId: r.room_id, name: r.name, defaultOn: r.default_on };
  });
}

/** An order that counts today. */
export interface Order {
  id: number;
  /** Who typed it. */
  player: string;
  /** Given from your seat (by you, or by whoever held it before you). */
  mine: boolean;
  action: string;
  /** A name, "Day kill victim", or null. */
  target: string | null;
  daykill: boolean;
  /** Cleaned HTML; '' for none. */
  note: string;
  at: string;
}

const OrderRow = z.object({
  id: z.number(),
  player: z.string(),
  mine: flag,
  action: z.string(),
  target: z.string().nullable(),
  daykill: flag,
  note: z.string(),
  at: time,
});

/** An order row as an {@link Order}. */
function toOrder(o: z.infer<typeof OrderRow>): Order {
  return { id: o.id, player: o.player, mine: o.mine, action: o.action, target: o.target, daykill: o.daykill, note: o.note, at: o.at };
}

/** The orders that count today: your seat's, and in a group your group's; the latest first. */
export async function orderCurrent(auth: RequestAuth, gameId: number): Promise<Order[]> {
  const rows = await callProc(auth.account, 'order_current', [requireUser(auth), gameId]);
  return rows.map((row) => toOrder(OrderRow.parse(row)));
}

/** An order from your seat's history, with its day and whether it was canceled. */
export interface PastOrder extends Order {
  day: number;
  cancelled: boolean;
}

const PastOrderRow = OrderRow.extend({ day: z.number(), cancelled: flag });

/** Every order of your seat (and your group), newest first. */
export async function orderHistory(auth: RequestAuth, gameId: number): Promise<PastOrder[]> {
  const rows = await callProc(auth.account, 'order_history', [requireUser(auth), gameId]);
  return rows.map((row) => {
    const o = PastOrderRow.parse(row);
    return { ...toOrder(o), day: o.day, cancelled: o.cancelled };
  });
}

/** Your order state in one game, for its My Games card. */
export interface OrderStatus {
  gameId: number;
  actionCount: number;
  /** How many of your actions have an order in today (yours or your group's). */
  orderCount: number;
  locked: boolean;
  alive: boolean;
}

/** Your order state in each running game where you hold a seat (the game cards). */
export async function orderStatus(auth: RequestAuth): Promise<OrderStatus[]> {
  const rows = await callProc(auth.account, 'order_status', [requireUser(auth)]);
  return rows.map((row) => {
    const s = z
      .object({ game_id: z.number(), action_count: z.coerce.number(), order_count: z.coerce.number(), locked: flag, alive: flag })
      .parse(row);
    return { gameId: s.game_id, actionCount: s.action_count, orderCount: s.order_count, locked: s.locked, alive: s.alive };
  });
}

/** An order to give or cancel, as the route passes it on. */
export interface OrderInput {
  /** One of your actions, as orderView lists it. */
  action: string;
  /** A person from orderTargets. */
  targetId?: number | null;
  /** The target is today's day kill victim. */
  daykill?: boolean;
  /** The note, already through safeHtml. */
  note?: string | null;
  /** Rooms from orderRooms to post the order to. */
  roomIds?: readonly number[];
  /** Cancel the order that counts today for this action instead. */
  cancel?: boolean;
}

/** A given order and the chat lines it posted. */
export interface OrderPosted {
  orderId: number;
  /** The chat line it posted in each room. */
  messages: { roomId: number; messageId: number }[];
}

/** Gives (or cancels) an order and posts it to the chosen rooms. */
export async function orderSubmit(auth: RequestAuth, gameId: number, input: OrderInput): Promise<OrderPosted> {
  const rows = await callProc(auth.account, 'order_submit', [
    requireUser(auth),
    gameId,
    input.action,
    input.targetId ?? null,
    input.daykill ? 1 : 0,
    input.note ?? null,
    input.roomIds && input.roomIds.length > 0 ? JSON.stringify(input.roomIds) : null,
    input.cancel ? 1 : 0,
  ]);
  const r = z
    .object({
      order_id: z.number(),
      messages: z
        .union([z.string().transform((text) => JSON.parse(text) as unknown), z.array(z.unknown())])
        .pipe(z.array(z.object({ room_id: z.coerce.number(), message_id: z.coerce.number() }))),
    })
    .parse(rows[0]);
  return { orderId: r.order_id, messages: r.messages.map((m) => ({ roomId: m.room_id, messageId: m.message_id })) };
}

/** Locks your orders for the day (only while alive) or unlocks them; returns whether they are locked. */
export async function orderSetLock(auth: RequestAuth, gameId: number, lock: boolean): Promise<boolean> {
  const rows = await callProc(auth.account, 'order_set_lock', [requireUser(auth), gameId, lock ? 1 : 0]);
  return z.object({ locked: flag }).parse(rows[0]).locked;
}

/** An order in the editors' log, with its seat, role type and group. */
export interface OrderLogEntry extends PastOrder {
  seatId: number | null;
  roleType: string | null;
  groupName: string | null;
}

/** Every order in a game (one day, or all), newest first: the game's editors only. */
export async function orderLog(auth: RequestAuth, gameId: number, day: number | null = null): Promise<OrderLogEntry[]> {
  const rows = await callProc(auth.account, 'order_log', [requireUser(auth), gameId, day]);
  return rows.map((row) => {
    const o = PastOrderRow.omit({ mine: true })
      .extend({ seat_id: z.number().nullable(), role_type: z.string().nullable(), group_name: z.string().nullable() })
      .parse(row);
    return {
      ...toOrder({ ...o, mine: false }),
      day: o.day,
      cancelled: o.cancelled,
      seatId: o.seat_id,
      roleType: o.role_type,
      groupName: o.group_name,
    };
  });
}

/** One seat's order setup, as the editors see and save it. */
export interface SeatOrderSetup {
  seatId: number;
  /** Who holds the seat now (read only). */
  player?: string;
  alive?: boolean;
  /** Comma-separated actions, as typed: show as text. */
  actions: string;
  targetType: OrderTargetType;
  noteAllowed: boolean;
  groupName: string | null;
  locked?: boolean;
}

/** Every seat's order setup in a game: the game's editors only. */
export async function orderSetupGet(auth: RequestAuth, gameId: number): Promise<Required<SeatOrderSetup>[]> {
  const rows = await callProc(auth.account, 'order_setup_get', [requireUser(auth), gameId]);
  return rows.map((row) => {
    const s = z
      .object({
        seat_id: z.number(),
        player: z.string(),
        alive: flag,
        actions: z.string(),
        target_type: TargetType,
        note_allowed: flag,
        group_name: z.string().nullable(),
        locked: flag,
      })
      .parse(row);
    return {
      seatId: s.seat_id,
      player: s.player,
      alive: s.alive,
      actions: s.actions,
      targetType: s.target_type,
      noteAllowed: s.note_allowed,
      groupName: s.group_name,
      locked: s.locked,
    };
  });
}

/** Saves the listed seats' order setup at once: the game's editors only. Returns how many were saved. */
export async function orderSetupSet(auth: RequestAuth, gameId: number, seats: readonly SeatOrderSetup[]): Promise<number> {
  const json = JSON.stringify(
    seats.map((s) => ({ seat_id: s.seatId, actions: s.actions, target_type: s.targetType, note: s.noteAllowed, group: s.groupName })),
  );
  const rows = await callProc(auth.account, 'order_setup_set', [requireUser(auth), gameId, json]);
  return z.object({ seats: z.coerce.number() }).parse(rows[0]).seats;
}
