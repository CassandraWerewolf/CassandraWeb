// Physics orders (phase 6): a player moves their seat through an exit and
// picks up, passes or drops items; the jobs service carries the orders out
// on the game's schedule (or at once, when the schedule says 'immediate').
// Orders belong to the seat, so a replacement takes them over.
//
//   GET    /api/games/:id/physics/me                   → PhysicsMe (the player's order form)
//   POST   /api/games/:id/physics/orders/move          MoveOrderInput → MoveOrderResult
//   DELETE /api/games/:id/physics/orders/move          → MoveOrderResult  cancel the move order
//   POST   /api/games/:id/physics/orders/items         ItemOrdersInput → ItemOrdersResult
//   DELETE /api/games/:id/physics/orders/items/:item   → ItemOrdersResult  cancel that item's order
//   GET    /api/games/:id/physics/orders               → PhysicsOrders (the game's editors)
//   POST   /api/games/:id/physics/run                  PhysicsRunInput → PhysicsRunResult (the game's editors)
//
// Times are UTC, ISO 8601.
import { z } from 'zod';
import { Frequency, ItemMobility } from './physics.ts';

const id = z.number().int().positive();

export const MoveOutcome = z.enum(['done', 'no_seat', 'dead', 'nowhere', 'no_exit', 'no_key', 'too_heavy', 'exhausted']);
export type MoveOutcome = z.infer<typeof MoveOutcome>;
export const ItemOutcome = z.enum([
  'done',
  'no_seat',
  'dead',
  'nowhere',
  'not_here',
  'hidden',
  'fixed',
  'not_held',
  'target_gone',
  'apart',
  'too_many',
]);
export type ItemOutcome = z.infer<typeof ItemOutcome>;
export const ItemOrderKind = z.enum(['pickup', 'pass', 'drop']);
export type ItemOrderKind = z.infer<typeof ItemOrderKind>;
export const OrderStatus = z.enum(['active', 'canceled', 'processed']);

// ---- Requests ----

export const MoveOrderInput = z.strictObject({ exit: id });
export type MoveOrderInput = z.input<typeof MoveOrderInput>;

/** One item's order: keep cancels its active order. A target only for pass. */
export const ItemOrderInput = z.strictObject({
  item: id,
  kind: z.enum(['pickup', 'pass', 'drop', 'keep']),
  target: id.optional(),
});
export const ItemOrdersInput = z.strictObject({ orders: z.array(ItemOrderInput).min(1).max(50) });
export type ItemOrdersInput = z.input<typeof ItemOrdersInput>;

export const PhysicsRunInput = z.strictObject({ kind: z.enum(['items', 'moves']) });
export type PhysicsRunInput = z.input<typeof PhysicsRunInput>;

// ---- Answers ----

export const MoveOrderResult = z.object({
  /** The new order; null after a cancel. */
  order: z.number().nullable(),
  /** Carried out now (the game processes moves at once). */
  processed: z.boolean(),
  outcome: MoveOutcome.nullable(),
  /** What Cassandra told the seat's mod chat, when it couldn't be done. */
  message: z.string().nullable(),
});
export type MoveOrderResult = z.output<typeof MoveOrderResult>;

export const ItemOrdersResult = z.object({
  results: z.array(
    z.object({
      item: z.number(),
      kind: z.enum(['pickup', 'pass', 'drop', 'keep']),
      /** The new order; null for keep. */
      order: z.number().nullable(),
      /** An active order for this item was replaced or canceled. */
      canceled: z.boolean(),
      /** When carried out now; null otherwise. */
      outcome: ItemOutcome.nullable(),
      message: z.string().nullable(),
    }),
  ),
});
export type ItemOrdersResult = z.output<typeof ItemOrdersResult>;

export const PhysicsMe = z.object({
  seat: z.number(),
  location: z.object({ id: z.number(), name: z.string(), description: z.string().nullable() }).nullable(),
  movesUsed: z.number(),
  /** The seat's own limit, else the game's; null: none. */
  moveLimit: z.number().nullable(),
  itemLimit: z.number().nullable(),
  exits: z.array(z.object({ id: z.number(), name: z.string() })),
  itemsHere: z.array(z.object({ id: z.number(), name: z.string(), mobility: ItemMobility })),
  myItems: z.array(z.object({ id: z.number(), name: z.string(), mobility: ItemMobility, description: z.string().nullable() })),
  /** The other living seats, by the name physics uses; here: in the same place. */
  seats: z.array(z.object({ id: z.number(), name: z.string(), here: z.boolean() })),
  moveOrder: z.object({ id: z.number(), exit: z.number(), exitName: z.string() }).nullable(),
  itemOrders: z.array(
    z.object({
      id: z.number(),
      item: z.number(),
      itemName: z.string(),
      kind: ItemOrderKind,
      target: z.number().nullable(),
      targetName: z.string().nullable(),
    }),
  ),
  /** When orders are carried out: next is null for immediate. */
  schedule: z.array(z.object({ type: z.enum(['item', 'movement']), frequency: Frequency, next: z.string().nullable() })),
});
export type PhysicsMe = z.output<typeof PhysicsMe>;

const orderCommon = {
  id: z.number(),
  seat: z.number().nullable(),
  seatName: z.string().nullable(),
  sentBy: z.string().nullable(),
  status: OrderStatus,
  time: z.string().nullable(),
};

export const PhysicsOrders = z.object({
  moves: z.array(z.object({ ...orderCommon, exit: z.number(), exitName: z.string().nullable(), outcome: MoveOutcome.nullable() })),
  items: z.array(
    z.object({
      ...orderCommon,
      item: z.number(),
      itemName: z.string().nullable(),
      kind: ItemOrderKind,
      target: z.number().nullable(),
      targetName: z.string().nullable(),
      outcome: ItemOutcome.nullable(),
    }),
  ),
});
export type PhysicsOrders = z.output<typeof PhysicsOrders>;

export const PhysicsRunResult = z.object({ done: z.number(), refused: z.number() });
export type PhysicsRunResult = z.output<typeof PhysicsRunResult>;
