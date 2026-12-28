// The live layer's events (Live_events, rebuild migration 24) and typing notes.
import { z } from 'zod';

/** The kinds of Live_events rows. */
export const LIVE_KINDS = ['message', 'edit', 'reaction', 'hide', 'read', 'thread_read', 'order', 'order_lock', 'game', 'room'] as const;
/** A Live_events row's kind. */
export type LiveKind = (typeof LIVE_KINDS)[number];

const id = z.coerce.number().int().positive();
const maybeId = id.nullable();

/** One outbox row: ids only (live_events_after). */
export const LiveEvent = z.object({
  id,
  kind: z.enum(LIVE_KINDS),
  game_id: maybeId,
  room_id: maybeId,
  root_id: maybeId,
  message_id: maybeId,
  order_id: maybeId,
  seat_id: maybeId,
  user_id: maybeId,
});
/** A Live_events row. */
export type LiveEvent = z.infer<typeof LiveEvent>;

/**
 * Someone is typing: crosses the API copies over Valkey and is never stored.
 * The room's name for the typist, never a user id; `stream` is the typist's
 * own stream, which doesn't show it.
 */
export const TypingNote = z.object({
  room: id,
  name: z.string().max(100),
  color: z.string().max(7).nullable(),
  stream: z.string().max(40),
});
/** A typing note. */
export type TypingNote = z.infer<typeof TypingNote>;
