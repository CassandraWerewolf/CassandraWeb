// Game orders (step 5.1; rules in sql/procedures/orders/). Everything needs a
// login. Orders belong to the seat: a replacement sees and can cancel what
// the seat ordered today.
//
//   GET  /api/games/:id/orders            → OrderForm  your form, targets, rooms and today's orders
//   GET  /api/games/:id/orders/history    → PastOrder[]  your seat's (and group's), newest first
//   POST /api/games/:id/orders            OrderRequest → OrderPosted
//   PUT  /api/games/:id/orders/lock       OrderLockRequest → OrderLockRequest
//   GET  /api/games/:id/orders/log?day=   → OrderLogEntry[]  the game's editors
//   GET  /api/games/:id/orders/setup      → SeatOrderSetup[]  the game's editors
//   PUT  /api/games/:id/orders/setup      OrderSetupRequest → OrderSetupAnswer
//
// Errors: 403 no_seat (you hold no seat in this running game), 409 dead or
// locked, 400 for a wrong action, target, note or room (the code says which);
// 404 not_allowed for the editors' log and setup.
import { z } from 'zod';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const time = z.string();

/** Whom an action may target: nobody, living players, dead players, or anyone. */
export const OrderTargetType = z.enum(['none', 'alive', 'dead', 'all']);
/** Whom an order may target. */
export type OrderTargetType = z.infer<typeof OrderTargetType>;

/** Your order form's settings today: the day and phase, your actions, targets, note, group and lock state. */
export const OrderView = z.object({
  day: z.number().int().nonnegative(),
  phase: z.enum(['day', 'night']),
  /** Your actions, as the form offers them. */
  actions: z.array(z.string()),
  targetType: OrderTargetType,
  noteAllowed: z.boolean(),
  /** Your order group: its members see each other's orders. */
  groupName: z.string().nullable(),
  /** Your orders are locked: you can't give or cancel any. */
  locked: z.boolean(),
  /** Your seat is alive. */
  alive: z.boolean(),
});

/** A choice in the order form's target list. */
export const OrderTarget = z.object({
  /** A person; null for today's day kill victim. */
  targetId: id.nullable(),
  /** This is today's day kill victim (targetId is null). */
  daykill: z.boolean(),
  /** The name to show. */
  name: z.string(),
  status: z.enum(['Living', 'Dead', 'Day kill']),
});
/** A target the order form offers. */
export type OrderTarget = z.infer<typeof OrderTarget>;

/** A chat room the order may also be posted to. */
export const OrderRoom = z.object({
  roomId: id,
  name: z.string(),
  /** Ticked at first ("Mod chat -" rooms). */
  defaultOn: z.boolean(),
});

/** An order that counts today, as the form shows it. */
export const Order = z.object({
  id,
  /** Who typed it. */
  player: z.string(),
  /** Given from your seat (by you, or by whoever held it before you). */
  mine: z.boolean(),
  /** The action, as the seat's setup names it. */
  action: z.string(),
  /** A name, "Day kill victim", or null. */
  target: z.string().nullable(),
  daykill: z.boolean(),
  /** Cleaned HTML; '' for none. */
  note: z.string(),
  /** When it was given (UTC, ISO 8601). */
  at: time,
});
/** An order given today. */
export type Order = z.infer<typeof Order>;

/** The answer of GET /api/games/:id/orders: your form, its targets and rooms, and today's orders. */
export const OrderForm = z.object({
  view: OrderView,
  targets: z.array(OrderTarget),
  rooms: z.array(OrderRoom),
  /** The orders that count today, the latest first. */
  today: z.array(Order),
});
/** Your order form and today's orders. */
export type OrderForm = z.infer<typeof OrderForm>;

/**
 * An order from your history (GET /api/games/:id/orders/history): an {@link Order} with its day and whether it was cancelled.
 */
export const PastOrder = Order.extend({ day: z.number().int().nonnegative(), cancelled: z.boolean() });
/** An order from your seat's history. */
export type PastOrder = z.infer<typeof PastOrder>;

/**
 * An order in the editors' log (GET /api/games/:id/orders/log): a {@link PastOrder} with its seat, role type and group.
 */
export const OrderLogEntry = PastOrder.extend({
  seatId: id.nullable(),
  roleType: z.string().nullable(),
  groupName: z.string().nullable(),
});
/** An order in the game editors' log. */
export type OrderLogEntry = z.infer<typeof OrderLogEntry>;

/** The longest note as typed; after cleaning it may be at most 255 characters. */
export const ORDER_NOTE_TYPED_MAX = 2000;

/**
 * The body of POST /api/games/:id/orders: give (or cancel) today's order for one of your actions.
 *
 * @remarks A target or the day kill victim, not both.
 */
export const OrderRequest = z
  .object({
    /** One of your actions. */
    action: z.string().min(1).max(255),
    /** A person from the form's targets. */
    target: id.optional(),
    /** The target is today's day kill victim (by day only). */
    daykillVictim: z.boolean().optional(),
    /** Only where the action takes a note. */
    note: z.string().max(ORDER_NOTE_TYPED_MAX).optional(),
    /** Rooms from the form to post the order to. */
    rooms: z.array(id).max(50).optional(),
    /** Cancel today's order for this action instead. */
    cancel: z.boolean().optional(),
  })
  .refine((o) => !(o.target !== undefined && o.daykillVictim), 'a target or the day kill victim, not both');
/** An order to give or cancel. */
export type OrderRequest = z.infer<typeof OrderRequest>;

/** The answer of POST /api/games/:id/orders: the order's id and the chat lines it posted. */
export const OrderPosted = z.object({
  orderId: id,
  /** The chat line it posted in each room. */
  messages: z.array(z.object({ roomId: id, messageId: id })),
});
/** A given order and its chat lines. */
export type OrderPosted = z.infer<typeof OrderPosted>;

/** The body (and answer) of PUT /api/games/:id/orders/lock: lock or unlock your orders for today. */
export const OrderLockRequest = z.object({ locked: z.boolean() });
/** Whether your orders are locked. */
export type OrderLockRequest = z.infer<typeof OrderLockRequest>;

/** The query of GET /api/games/:id/orders/log: one day, or every day when left out. */
export const OrderLogQuery = z.object({ day: z.coerce.number().int().nonnegative().optional() });

/** One seat's order setup, as the game's editors see it (GET /api/games/:id/orders/setup). */
export const SeatOrderSetup = z.object({
  seatId: id,
  /** Who holds the seat now. */
  player: z.string(),
  alive: z.boolean(),
  /** Comma-separated actions, as typed: show as text. */
  actions: z.string(),
  targetType: OrderTargetType,
  noteAllowed: z.boolean(),
  /** The seat's order group, or null. */
  groupName: z.string().nullable(),
  /** The seat's orders are locked. */
  locked: z.boolean(),
});
/** One seat's order setup. */
export type SeatOrderSetup = z.infer<typeof SeatOrderSetup>;

/**
 * The body of PUT /api/games/:id/orders/setup: each seat's actions (comma-separated), target type, note and group. The game's editors only.
 */
export const OrderSetupRequest = z.object({
  seats: z
    .array(
      z.object({
        seatId: id,
        actions: z.string().max(4000),
        targetType: OrderTargetType,
        noteAllowed: z.boolean(),
        groupName: z.string().max(50).nullable(),
      }),
    )
    .min(1)
    .max(200),
});
/** New order setups for some of a game's seats. */
export type OrderSetupRequest = z.infer<typeof OrderSetupRequest>;

/** The answer of PUT /api/games/:id/orders/setup: how many seats were saved. */
export const OrderSetupAnswer = z.object({ seats: count });
/** How many seats' order setups were saved. */
export type OrderSetupAnswer = z.infer<typeof OrderSetupAnswer>;
