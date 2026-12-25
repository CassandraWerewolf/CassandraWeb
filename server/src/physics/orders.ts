// Physics orders (phase 6; shapes: cassy-shared/api physicsOrders.ts). A
// player's move and item orders, and the moderators' list and "run now".
// Each is one procedure (sql/procedures/physics/): who may, and every rule
// of carrying an order out, are decided there. The jobs service runs the
// scheduled processing (src/jobs/physics.ts).

import {
  ItemOutcome,
  MoveOutcome,
  type ItemOrdersInput,
  type ItemOrdersResult,
  type MoveOrderResult,
  type PhysicsMe,
  type PhysicsOrders,
  type PhysicsRunResult,
} from 'cassy-shared/api';
import { Frequency, ItemMobility } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { storedDateTime } from '../games/deadlines.ts';
import { PermissionDenied } from '../permissions.ts';
import { cleanedText } from '../players/pages.ts';
import { gameClock, nextSlot, slotInstant } from './schedule.ts';

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
/** JSON_OBJECT writes a comparison as 1 or 0. */
const bool = z.union([z.boolean(), z.number()]).transform((v) => v === true || v === 1);
const num = z.coerce.number();

/** What Cassandra tells the seat's mod chat when a move can't be done (physics_move_apply). */
export const MOVE_OUTCOME_TEXT: Record<z.infer<typeof MoveOutcome>, string | null> = {
  done: null,
  no_seat: null,
  dead: null,
  nowhere: "You can't go that way from where you are.",
  no_exit: "You can't go that way from where you are.",
  no_key: 'You need the right key to go that way.',
  too_heavy: 'You try to move, but you are holding too much!',
  exhausted: 'You are too exhausted to travel any further for now.',
};

/** What Cassandra tells the seat's mod chat when an item order can't be done (physics_item_apply). */
export const ITEM_OUTCOME_TEXT: Record<z.infer<typeof ItemOutcome>, string | null> = {
  done: null,
  no_seat: null,
  dead: null,
  fixed: "That item can't be moved.",
  not_here: 'That item is no longer here.',
  hidden: 'That item is no longer here.',
  too_many: 'You cannot hold any more items.',
  not_held: 'You no longer have that item.',
  target_gone: 'You were unable to pass an item.',
  apart: 'You were unable to pass an item.',
  nowhere: 'You have nowhere to drop that.',
};

const MeRow = z.object({
  seat_id: num,
  location: json(z.object({ id: z.number(), name: z.string(), description: z.string().nullable() }).nullable()),
  moves_used: num,
  move_limit: num.nullable(),
  item_limit: num.nullable(),
  exits: json(z.array(z.object({ id: z.number(), name: z.string() }))),
  items_here: json(z.array(z.object({ id: z.number(), name: z.string(), mobility: ItemMobility }))),
  my_items: json(z.array(z.object({ id: z.number(), name: z.string(), mobility: ItemMobility, description: z.string().nullable() }))),
  seats: json(z.array(z.object({ id: z.number(), name: z.string(), here: bool }))),
  move_order: json(z.object({ id: z.number(), exit: z.number(), exitName: z.string() }).nullable()),
  item_orders: json(
    z.array(
      z.object({
        id: z.number(),
        item: z.number(),
        itemName: z.string(),
        kind: z.enum(['pickup', 'pass', 'drop']),
        target: z.number().nullable(),
        targetName: z.string().nullable(),
      }),
    ),
  ),
  schedule: json(
    z.array(z.object({ type: z.enum(['item', 'movement']), frequency: Frequency, minute: z.number(), hour: z.number().nullable() })),
  ),
});

/** The player's order form: where their seat stands and what it may do. */
export async function physicsMe(auth: RequestAuth, gameId: number, now: Temporal.Instant = Temporal.Now.instant()): Promise<PhysicsMe> {
  const rows = await callProc(auth.account, 'physics_me', [requireUser(auth), gameId]);
  const r = MeRow.parse(rows[0]);
  const clock = gameClock(now);
  return {
    seat: r.seat_id,
    location: r.location ? { ...r.location, description: cleanedText(r.location.description) } : null,
    movesUsed: r.moves_used,
    moveLimit: r.move_limit,
    itemLimit: r.item_limit,
    exits: r.exits,
    itemsHere: r.items_here,
    myItems: r.my_items.map((i) => ({ ...i, description: cleanedText(i.description) })),
    seats: r.seats,
    moveOrder: r.move_order,
    itemOrders: r.item_orders,
    schedule: r.schedule.map((s) => {
      const next = nextSlot(s, clock);
      return { type: s.type, frequency: s.frequency, next: next ? slotInstant(next) : null };
    }),
  };
}

const MoveRow = z.object({ order_id: num.nullable(), processed: bool, outcome: MoveOutcome.nullable() });

/** A move procedure's row as a {@link MoveOrderResult}, with Cassandra's words for an outcome. */
function moveResult(row: unknown): MoveOrderResult {
  const r = MoveRow.parse(row);
  return { order: r.order_id, processed: r.processed, outcome: r.outcome, message: r.outcome ? MOVE_OUTCOME_TEXT[r.outcome] : null };
}

/** Move through an exit (replacing the seat's move order), or cancel it (exit null). */
export async function moveOrder(auth: RequestAuth, gameId: number, exitId: number | null): Promise<MoveOrderResult> {
  const rows = await callProc(auth.account, 'physics_move_order', [requireUser(auth), gameId, exitId]);
  return moveResult(rows[0]);
}

const ItemRow = z.object({
  results: json(
    z.array(
      z.object({
        item: num,
        kind: z.enum(['pickup', 'pass', 'drop', 'keep']),
        order: num.nullable(),
        canceled: bool,
        outcome: ItemOutcome.nullable(),
      }),
    ),
  ),
});

/** Item orders, in the order given; keep cancels an item's order. */
export async function itemOrders(auth: RequestAuth, gameId: number, input: ItemOrdersInput): Promise<ItemOrdersResult> {
  const orders = input.orders.map((o) => ({ item: o.item, kind: o.kind, target: o.target ?? null }));
  const rows = await callProc(auth.account, 'physics_item_orders', [requireUser(auth), gameId, JSON.stringify(orders)]);
  const r = ItemRow.parse(rows[0]);
  return { results: r.results.map((x) => ({ ...x, message: x.outcome ? ITEM_OUTCOME_TEXT[x.outcome] : null })) };
}

/** Database time ("YYYY-MM-DD HH:MM:SS", the game clock) as UTC ISO. */
function utc(value: string | null): string | null {
  return storedDateTime(value)?.toInstant().toString() ?? null;
}

const OrdersRow = z.object({
  moves: json(z.array(z.record(z.string(), z.unknown()))),
  items: json(z.array(z.record(z.string(), z.unknown()))),
});

/** The game's orders, for its editors. */
export async function physicsOrders(auth: RequestAuth, gameId: number): Promise<PhysicsOrders> {
  const rows = await callProc(auth.account, 'physics_orders_view', [requireUser(auth), gameId]);
  const r = OrdersRow.parse(rows[0]);
  const time = <T extends Record<string, unknown>>(o: T) => ({ ...o, time: utc(typeof o.time === 'string' ? o.time : null) });
  return { moves: r.moves.map(time), items: r.items.map(time) } as PhysicsOrders;
}

/** A moderator carries out the game's active orders of one kind now. */
export async function runPhysicsNow(auth: RequestAuth, gameId: number, kind: 'items' | 'moves'): Promise<PhysicsRunResult> {
  const rows = await callProc(auth.account, 'physics_run_now', [requireUser(auth), gameId, kind === 'items' ? 'item' : 'movement']);
  return z.object({ done: num, refused: num }).parse(rows[0]);
}
