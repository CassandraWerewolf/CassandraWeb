// The live stream (step 4.7):
//   GET  /api/live?after=<id>&room=<room>   Server-Sent Events, for anyone
//   POST /api/live/typing TypingRequest     → 204; 401 logged_out, 403 with the
//                                           reason you can't post there, 503 live_off
// Each event's data is JSON in the shape below. Every event from the outbox
// (and each ping) carries its id, so a reconnect resumes where it stopped.
import { z } from 'zod';

const id = z.number().int().nonnegative();

/** First on every stream: this stream's id (for typing) and the newest event id. */
export const LiveHello = z.object({ stream: z.string(), position: id });

/**
 * A chat line as you see it: new, edited, reacted to or hidden. `message` is
 * the row chat_messages gives (phase 5 moves its full shape here); a thread
 * reply also brings its first message (`root`, whose reply count changed).
 */
export const LiveChat = z.object({
  kind: z.enum(['message', 'edit', 'reaction', 'hide']),
  gameId: id.nullable(),
  roomId: id.nullable(),
  rootId: id.nullable(),
  message: z.looseObject({ id }),
  root: z.looseObject({ id }).optional(),
});

/** Your read pointer moved (your other tabs and devices); roomId null: the whole game. */
export const LiveRead = z.object({ gameId: id.nullable(), roomId: id.nullable(), rootId: id.nullable() });

/** Something about a game changed (`orders`: orders that concern you; `game`: what its public page shows). */
export const LiveGameNote = z.object({ gameId: id.nullable() });

/** Someone is typing in the room you have open, under the name the room shows. */
export const LiveTyping = z.object({ roomId: id, name: z.string(), color: z.string().nullable() });

const Empty = z.object({});

/** Every event the stream sends, by name. */
export const LIVE_EVENTS = {
  hello: LiveHello,
  chat: LiveChat,
  read: LiveRead,
  orders: LiveGameNote,
  game: LiveGameNote,
  typing: LiveTyping,
  /** Too far behind (or the outbox moved): reload everything. */
  reset: Empty,
  /** Your login changed or ended: reload who you are. */
  login: Empty,
  /** Every 25 s; keeps the connection open. */
  ping: Empty,
} as const;
export type LiveEventName = keyof typeof LIVE_EVENTS;
export type LiveEventData<K extends LiveEventName> = z.infer<(typeof LIVE_EVENTS)[K]>;

/** POST /api/live/typing: the room, and your stream's id from `hello` (so your own stream isn't told). */
export const TypingRequest = z.object({ room: z.number().int().positive(), stream: z.string().min(1).max(40) });
export type TypingRequest = z.infer<typeof TypingRequest>;
