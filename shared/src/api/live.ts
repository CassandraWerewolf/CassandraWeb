// The live stream (step 4.7):
//   GET  /api/live?after=<id>&room=<room>   Server-Sent Events, for anyone
//   POST /api/live/typing TypingRequest     → 204; 401 logged_out, 403 with the
//                                           reason you can't post there, 503 live_off
// Each event's data is JSON in the shape below. Every event from the outbox
// (and each ping) carries its id, so a reconnect resumes where it stopped.
import { z } from 'zod';
import { ChatMessage } from './chat.ts';

const id = z.number().int().nonnegative();

/** First on every stream: this stream's id (for typing) and the newest event id. */
export const LiveHello = z.object({ stream: z.string(), position: id });

/**
 * A chat line as you see it: new, edited, reacted to or hidden, in the shape
 * GET /api/chat/rooms/:room/messages gives; a thread reply also brings its
 * first message (`root`, whose reply count changed).
 */
export const LiveChat = z.object({
  kind: z.enum(['message', 'edit', 'reaction', 'hide']),
  gameId: id.nullable(),
  roomId: id.nullable(),
  rootId: id.nullable(),
  message: ChatMessage,
  root: ChatMessage.optional(),
});

/** Your read pointer moved (your other tabs and devices); roomId null: the whole game. */
export const LiveRead = z.object({ gameId: id.nullable(), roomId: id.nullable(), rootId: id.nullable() });

/** Something about a game changed (`orders`: orders that concern you; `game`: what its public page shows). */
export const LiveGameNote = z.object({ gameId: id.nullable() });

/** A chat room's setup changed in a way that concerns you (rooms, members, locks, windows); roomId null: a room was deleted. */
export const LiveRoomNote = z.object({ gameId: id.nullable(), roomId: id.nullable() });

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
  rooms: LiveRoomNote,
  typing: LiveTyping,
  /** Too far behind (or the outbox moved): reload everything. */
  reset: Empty,
  /** Your login changed or ended: reload who you are. */
  login: Empty,
  /** Every 25 s; keeps the connection open. */
  ping: Empty,
} as const;
/** The name of a live stream event: hello, chat, read, orders, game, rooms, typing, reset, login or ping. */
export type LiveEventName = keyof typeof LIVE_EVENTS;
/**
 * The data an event of name `K` carries.
 * @example `LiveEventData<'chat'>` is a {@link LiveChat} value.
 */
export type LiveEventData<K extends LiveEventName> = z.infer<(typeof LIVE_EVENTS)[K]>;

/** POST /api/live/typing: the room, and your stream's id from `hello` (so your own stream isn't told). */
export const TypingRequest = z.object({ room: z.number().int().positive(), stream: z.string().min(1).max(40) });
/** A typing notice to send to the others in a room. */
export type TypingRequest = z.infer<typeof TypingRequest>;
