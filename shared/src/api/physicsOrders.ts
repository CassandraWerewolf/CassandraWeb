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

/**
 * How a move order ended: done, or why it couldn't be: no_seat, dead, nowhere (the seat stands nowhere), no_exit (the exit doesn't lead from there), no_key, too_heavy (it holds something heavy) or exhausted (no moves left).
 */
export const MoveOutcome = z.enum(['done', 'no_seat', 'dead', 'nowhere', 'no_exit', 'no_key', 'too_heavy', 'exhausted']);
/** How a move order ended. */
export type MoveOutcome = z.infer<typeof MoveOutcome>;
/**
 * How an item order ended: done, or why it couldn't be (the item isn't here, is hidden or fixed, isn't held, the target is gone or elsewhere, or the seat holds too many).
 */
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
/** How an item order ended. */
export type ItemOutcome = z.infer<typeof ItemOutcome>;
/** What an item order does: pick it up, pass it to another seat, or drop it where the seat stands. */
export const ItemOrderKind = z.enum(['pickup', 'pass', 'drop']);
/** An item order's kind. */
export type ItemOrderKind = z.infer<typeof ItemOrderKind>;
/** A physics order's state: active (waiting), canceled or processed. */
export const OrderStatus = z.enum(['active', 'canceled', 'processed']);

// ---- Requests ----

/** The body of POST /api/games/:id/physics/orders/move: the exit to go through. */
export const MoveOrderInput = z.strictObject({ exit: id });
/** A move order, as sent. */
export type MoveOrderInput = z.input<typeof MoveOrderInput>;

/** One item's order: pickup, pass (with a target seat) or drop; keep cancels its active order. */
export const ItemOrderInput = z.strictObject({
  item: id,
  kind: z.enum(['pickup', 'pass', 'drop', 'keep']),
  target: id.optional(),
});
/** The body of POST /api/games/:id/physics/orders/items: one order per item (1-50). */
export const ItemOrdersInput = z.strictObject({ orders: z.array(ItemOrderInput).min(1).max(50) });
/** Item orders, as sent. */
export type ItemOrdersInput = z.input<typeof ItemOrdersInput>;

/**
 * The body of POST /api/games/:id/physics/run (the game's editors): process the active item orders or move orders now.
 */
export const PhysicsRunInput = z.strictObject({ kind: z.enum(['items', 'moves']) });
/** Which kind of orders to process now. */
export type PhysicsRunInput = z.input<typeof PhysicsRunInput>;

// ---- Answers ----

/** The answer of giving or canceling a move order. */
export const MoveOrderResult = z.object({
  /** The new order; null after a cancel. */
  order: z.number().nullable(),
  /** Carried out now (the game processes moves at once). */
  processed: z.boolean(),
  /** How it ended, when carried out now; null otherwise. */
  outcome: MoveOutcome.nullable(),
  /** What Cassandra told the seat's mod chat, when it couldn't be done. */
  message: z.string().nullable(),
});
/** The result of a move order. */
export type MoveOrderResult = z.output<typeof MoveOrderResult>;

/** The answer of giving or canceling item orders: one result per item. */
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
      /** What Cassandra told the seat's mod chat, when it couldn't be done. */
      message: z.string().nullable(),
    }),
  ),
});
/** The results of item orders. */
export type ItemOrdersResult = z.output<typeof ItemOrdersResult>;

/** The answer of GET /api/games/:id/physics/me: the player's physics order form for their seat. */
export const PhysicsMe = z.object({
  seat: z.number(),
  /** Where the seat stands; null: nowhere. */
  location: z.object({ id: z.number(), name: z.string(), description: z.string().nullable() }).nullable(),
  /** Moves used this phase. */
  movesUsed: z.number(),
  /** The seat's own limit, else the game's; null: none. */
  moveLimit: z.number().nullable(),
  itemLimit: z.number().nullable(),
  /** The exits leading from where the seat stands. */
  exits: z.array(z.object({ id: z.number(), name: z.string() })),
  /** Items lying where the seat stands that can be picked up: obvious or concealed, not fixed. */
  itemsHere: z.array(z.object({ id: z.number(), name: z.string(), mobility: ItemMobility })),
  /** Items the seat holds. */
  myItems: z.array(z.object({ id: z.number(), name: z.string(), mobility: ItemMobility, description: z.string().nullable() })),
  /** The other living seats, by the name physics uses; here: in the same place. */
  seats: z.array(z.object({ id: z.number(), name: z.string(), here: z.boolean() })),
  /** The active move order, or null. */
  moveOrder: z.object({ id: z.number(), exit: z.number(), exitName: z.string() }).nullable(),
  /** The active item orders. */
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
/** A player's physics order form. */
export type PhysicsMe = z.output<typeof PhysicsMe>;

/** The fields every order in the editors' list has. */
const orderCommon = {
  id: z.number(),
  seat: z.number().nullable(),
  seatName: z.string().nullable(),
  /** Who gave the order (the person, not the seat). */
  sentBy: z.string().nullable(),
  status: OrderStatus,
  /** When the order was given (UTC), or null. */
  time: z.string().nullable(),
};

/** The answer of GET /api/games/:id/physics/orders (the game's editors): every move and item order, with outcomes. */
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
/** A game's physics orders, for its editors. */
export type PhysicsOrders = z.output<typeof PhysicsOrders>;

/** The answer of POST /api/games/:id/physics/run: how many orders were carried out and how many refused. */
export const PhysicsRunResult = z.object({ done: z.number(), refused: z.number() });
/** How many orders a run carried out or refused. */
export type PhysicsRunResult = z.output<typeof PhysicsRunResult>;
