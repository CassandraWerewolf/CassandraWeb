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

export const OrderTargetType = z.enum(['none', 'alive', 'dead', 'all']);
export type OrderTargetType = z.infer<typeof OrderTargetType>;

export const OrderView = z.object({
  day: z.number().int().nonnegative(),
  phase: z.enum(['day', 'night']),
  /** Your actions, as the form offers them. */
  actions: z.array(z.string()),
  targetType: OrderTargetType,
  noteAllowed: z.boolean(),
  /** Your order group: its members see each other's orders. */
  groupName: z.string().nullable(),
  locked: z.boolean(),
  alive: z.boolean(),
});

export const OrderTarget = z.object({
  /** A person; null for today's day kill victim. */
  targetId: id.nullable(),
  daykill: z.boolean(),
  name: z.string(),
  status: z.enum(['Living', 'Dead', 'Day kill']),
});
export type OrderTarget = z.infer<typeof OrderTarget>;

export const OrderRoom = z.object({
  roomId: id,
  name: z.string(),
  /** Ticked at first ("Mod chat -" rooms). */
  defaultOn: z.boolean(),
});

export const Order = z.object({
  id,
  /** Who typed it. */
  player: z.string(),
  /** Given from your seat (by you, or by whoever held it before you). */
  mine: z.boolean(),
  action: z.string(),
  /** A name, "Day kill victim", or null. */
  target: z.string().nullable(),
  daykill: z.boolean(),
  /** Cleaned HTML; '' for none. */
  note: z.string(),
  at: time,
});
export type Order = z.infer<typeof Order>;

export const OrderForm = z.object({
  view: OrderView,
  targets: z.array(OrderTarget),
  rooms: z.array(OrderRoom),
  /** The orders that count today, the latest first. */
  today: z.array(Order),
});
export type OrderForm = z.infer<typeof OrderForm>;

export const PastOrder = Order.extend({ day: z.number().int().nonnegative(), cancelled: z.boolean() });
export type PastOrder = z.infer<typeof PastOrder>;

export const OrderLogEntry = PastOrder.extend({
  seatId: id.nullable(),
  roleType: z.string().nullable(),
  groupName: z.string().nullable(),
});
export type OrderLogEntry = z.infer<typeof OrderLogEntry>;

/** The longest note as typed; after cleaning it may be at most 255 characters. */
export const ORDER_NOTE_TYPED_MAX = 2000;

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
export type OrderRequest = z.infer<typeof OrderRequest>;

export const OrderPosted = z.object({
  orderId: id,
  /** The chat line it posted in each room. */
  messages: z.array(z.object({ roomId: id, messageId: id })),
});
export type OrderPosted = z.infer<typeof OrderPosted>;

export const OrderLockRequest = z.object({ locked: z.boolean() });
export type OrderLockRequest = z.infer<typeof OrderLockRequest>;

export const OrderLogQuery = z.object({ day: z.coerce.number().int().nonnegative().optional() });

export const SeatOrderSetup = z.object({
  seatId: id,
  /** Who holds the seat now. */
  player: z.string(),
  alive: z.boolean(),
  /** Comma-separated actions, as typed: show as text. */
  actions: z.string(),
  targetType: OrderTargetType,
  noteAllowed: z.boolean(),
  groupName: z.string().nullable(),
  locked: z.boolean(),
});
export type SeatOrderSetup = z.infer<typeof SeatOrderSetup>;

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
export type OrderSetupRequest = z.infer<typeof OrderSetupRequest>;

export const OrderSetupAnswer = z.object({ seats: count });
export type OrderSetupAnswer = z.infer<typeof OrderSetupAnswer>;
