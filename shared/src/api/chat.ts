// The chat (step 5.1; plan "Live chat and live updates"). Everything needs a
// login. Who may read and post is decided in SQL (sql/procedures/chat/).
//
//   GET  /api/chat/rooms                       → ChatRoom[]  your chat list
//   GET  /api/chat/rooms/:room                 → ChatRoomDetail  one room and its members
//   GET  /api/chat/rooms/:room/messages?…      MessagePageQuery → ChatMessage[] (main flow, oldest first)
//   GET  /api/chat/rooms/:room/phases          → ChatPhase[]  Day/Night labels
//   POST /api/chat/rooms/:room/messages        ChatPostRequest → ChatPostAnswer
//   PUT  /api/chat/rooms/:room/read            ReadRequest → ReadState
//   GET  /api/chat/threads                     → ChatThread[]  the threads you're in
//   GET  /api/chat/threads/:root/messages?…    MessagePageQuery → ChatMessage[] (first message, then replies)
//   PUT  /api/chat/threads/:root/read          ReadRequest → ReadState
//   PUT  /api/chat/messages/:id                ChatEditRequest → ChatEditAnswer  your own, within 5 minutes
//   GET  /api/chat/messages/:id/versions       → ChatMessageVersion[]
//   PUT  /api/chat/messages/:id/hidden         ChatHideRequest → ChatHideAnswer  the game's editors
//   PUT  /api/chat/messages/:id/reactions      ChatReactRequest → ChatReactAnswer
//   PUT  /api/games/:id/chat/read-all          → ReadAllAnswer
//   GET  /api/games/:id/chat/search?…          ChatSearchQuery → ChatSearchResult[]
//
// Errors (docs/dev/api.md): 404 not_allowed for a room, thread or message
// you may not read (the same answer as one that doesn't exist); 403 with a
// CannotPostReason as the code when you can't post; the rest as
// server/src/api/refusals.ts lists them.
import { z } from 'zod';
import { CannotPostReason, ChatSender, isReactionEmoji } from '../chat/index.ts';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
/** UTC, ISO 8601. */
const time = z.string();
const queryId = z.coerce.number().int().positive();

/** A posting limit that applies to you in a room: whose limit it is, its size and what is left. */
export const PostLimit = z.object({
  /** 'room': the room's limit, shared by its members; 'you': your own. */
  scope: z.enum(['room', 'you']),
  /** The most messages allowed. */
  max: z.number().int(),
  /** How many messages may still be posted. */
  remaining: z.number().int(),
});
/** A room or personal posting limit and what is left of it. */
export type PostLimit = z.infer<typeof PostLimit>;

/** One emoji's reactions on a message: how many, who, and whether one is yours. */
export const ChatReaction = z.object({
  emoji: z.string(),
  count: count,
  /** The names the room shows for who reacted, oldest first. */
  names: z.array(z.string()),
  mine: z.boolean(),
});
/** One emoji's reactions on a message. */
export type ChatReaction = z.infer<typeof ChatReaction>;

/** The message a chat line quotes (replies to), as far as you may read it. */
export const QuotedMessage = z.object({
  id,
  /** False when you may not read it: then no author or text. */
  available: z.boolean(),
  authorName: z.string().nullable(),
  message: z.string().nullable(),
});

/** A chat message as you see it, in a room's main flow or in a thread. */
export const ChatMessage = z.object({
  id,
  /** When it was posted (UTC). */
  postTime: time,
  /** Cleaned HTML: render with the safe renderer. Null: hidden by the moderator (and you aren't an editor). */
  message: z.string().nullable(),
  sender: ChatSender,
  /** The name the room shows: the place's alias (kept after a moderator removes the place), else the typist's name; null for a hidden member or a message hidden from you. */
  authorName: z.string().nullable(),
  /** The author's color in this room, as CSS (#000000 for a message hidden from you). */
  authorColor: z.string(),
  /** /avatars/… under the author's own name only, never an alias. */
  avatar: z.string().nullable(),
  /** Hidden by a moderator. Only the game's editors still get its text, author and color. */
  hidden: z.boolean(),
  /** When its text last changed (UTC); null: never edited. */
  editedAt: time.nullable(),
  /** Earlier versions can be fetched from GET /api/chat/messages/:id/versions. */
  versionsAvailable: z.boolean(),
  /** The message it quotes; null for none. */
  replyTo: QuotedMessage.nullable(),
  /** Main flow: replies in its thread you may read; null for a thread reply. */
  replyCount: count.nullable(),
  /** When its newest thread reply was posted (UTC); null for none. */
  lastReplyAt: time.nullable(),
  reactions: z.array(ChatReaction),
  /** It mentions you: your own place, or a seat you hold now. */
  mentionsMe: z.boolean(),
});
/** A chat message as you see it. */
export type ChatMessage = z.infer<typeof ChatMessage>;

/** A chat room on your chat list (GET /api/chat/rooms), with your place in it and its unread counts. */
export const ChatRoom = z.object({
  roomId: id,
  gameId: id,
  gameTitle: z.string(),
  roomName: z.string(),
  /** You have a place in the room: your own, or the place of a seat you hold. */
  member: z.boolean(),
  /** Your read window; both null: the whole room. readsUntil null alone: still open. */
  readsFrom: time.nullable(),
  readsUntil: time.nullable(),
  /** Your alias here; null under your own name or when hidden. */
  myAlias: z.string().nullable(),
  /** You are a hidden member of this room (others don't see you in it). */
  hidden: z.boolean(),
  /** Someone in the room posts under an alias. */
  masked: z.boolean(),
  /** Why you can't post here now; null when you can. */
  cannotPostReason: CannotPostReason.nullable(),
  /** The limit on your posts here; null for none. */
  postLimit: PostLimit.nullable(),
  /** The newest main-flow message you've read; null: none, or no place in the room. */
  lastReadId: count.nullable(),
  /** Main-flow messages newer than your read pointer; null: no place in the room. */
  unreadCount: count.nullable(),
  /** Unread replies in threads you are in; null: no place in the room. */
  threadUnreadCount: count.nullable(),
  /** The newest main-flow message's id; null for an empty room. */
  lastMessageId: id.nullable(),
  /** When the newest main-flow message was posted (UTC); null for an empty room. */
  lastMessageAt: time.nullable(),
  /**
   * That message as you see it, for the list's preview: your read window, a
   * hidden message's missing text and author, and the room's names (an alias,
   * never a picture under one) all apply. Null for an empty room.
   */
  lastMessage: ChatMessage.nullable(),
});
/** A room on your chat list. */
export type ChatRoom = z.infer<typeof ChatRoom>;

/** A room member as the room shows them: their name or alias, color, and whether it is you. */
export const ChatMember = z.object({
  name: z.string(),
  color: z.string(),
  mine: z.boolean(),
  /** "Bob (replacing Alice)": Alice; only under no alias. */
  replacing: z.string().nullable(),
});
/** A room member as the room shows them. */
export type ChatMember = z.infer<typeof ChatMember>;

/** The answer of GET /api/chat/rooms/:room: the room and its members. */
export const ChatRoomDetail = z.object({ room: ChatRoom, members: z.array(ChatMember) });
/** One room and its members. */
export type ChatRoomDetail = z.infer<typeof ChatRoomDetail>;

/**
 * A Day or Night label for the chat: the phase, the day number and when that phase began (UTC). From GET /api/chat/rooms/:room/phases.
 */
export const ChatPhase = z.object({ phase: z.enum(['day', 'night']), day: z.number().int().positive(), startedAt: time });
/** When one Day or Night of the game began. */
export type ChatPhase = z.infer<typeof ChatPhase>;

/** A thread you are in (GET /api/chat/threads): its first message, room, game and reply counts. */
export const ChatThread = z.object({
  rootId: id,
  roomId: id,
  roomName: z.string(),
  gameId: id,
  gameTitle: z.string(),
  /** The first message's author as the room shows them; null when hidden from you. */
  rootAuthor: z.string().nullable(),
  /** The first message's cleaned HTML; null when hidden from you. */
  rootMessage: z.string().nullable(),
  rootHidden: z.boolean(),
  replyCount: count,
  unreadCount: count,
  lastReplyAt: time.nullable(),
});
/** A thread you are in. */
export type ChatThread = z.infer<typeof ChatThread>;

/** An earlier text of an edited message (cleaned HTML) and when it was replaced (UTC). */
export const ChatMessageVersion = z.object({ message: z.string(), replacedAt: time });
/** An earlier version of an edited message. */
export type ChatMessageVersion = z.infer<typeof ChatMessageVersion>;

/** A message found by GET /api/games/:id/chat/search, in a room you may read. */
export const ChatSearchResult = z.object({
  id,
  roomId: id,
  roomName: z.string(),
  /** The thread it is in; null: the main flow. */
  threadRootId: id.nullable(),
  postTime: time,
  message: z.string(),
  sender: ChatSender,
  authorName: z.string().nullable(),
  authorColor: z.string(),
  avatar: z.string().nullable(),
});
/** A chat search hit. */
export type ChatSearchResult = z.infer<typeof ChatSearchResult>;

/** Your read pointer in a room or thread after moving it (PUT …/read). */
export const ReadState = z.object({
  /** Null when you have no place in the room (or aren't in the thread): nothing changed. */
  lastReadId: count.nullable(),
  unreadCount: count.nullable(),
});
/** Your read pointer and unread count. */
export type ReadState = z.infer<typeof ReadState>;

/** The most messages one page returns. */
export const PAGE_MAX = 100;

/** Paging by id: before (older than), after (newer than), limit (1-100). */
export const MessagePageQuery = z.object({
  before: queryId.optional(),
  after: queryId.optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).optional(),
});
/** Paging options for a page of messages, by message id. */
export interface MessagePageQuery {
  /** Only messages older than this id. */
  before?: number;
  /** Only messages newer than this id. */
  after?: number;
  /** How many messages, 1-100. */
  limit?: number;
}

/** The longest message, typed (the old site's TEXT column held 65,535 bytes). */
export const MESSAGE_MAX = 65_535;

/** Message text as typed, at most {@link MESSAGE_MAX} characters. */
const typed = z.string().max(MESSAGE_MAX);

/** The body of POST /api/chat/rooms/:room/messages: the text and, optionally, what it replies to. */
export const ChatPostRequest = z.object({
  /** As typed: **bold**, *italic*, line breaks; the server formats and cleans it. */
  text: typed,
  /** The app's id for this message (1-64 characters): a resend with it returns the first copy. */
  clientId: z.string().min(1).max(64).optional(),
  /** Quote this message (same room, same flow). */
  replyTo: id.optional(),
  /** Reply in this message's thread. */
  threadRoot: id.optional(),
});
/** A new chat message to post. */
export type ChatPostRequest = z.infer<typeof ChatPostRequest>;

/** The answer of POST /api/chat/rooms/:room/messages: the new message's id. */
export const ChatPostAnswer = z.object({ id });
/** The id of a posted message. */
export type ChatPostAnswer = z.infer<typeof ChatPostAnswer>;

/** The body of PUT …/read: how far you have read. */
export const ReadRequest = z.object({
  /** Read up to this message; omitted or null: everything you may read. */
  upTo: id.nullable().optional(),
});
/** How far you have read. */
export type ReadRequest = z.infer<typeof ReadRequest>;

/** The answer of PUT /api/games/:id/chat/read-all: how many rooms were marked read. */
export const ReadAllAnswer = z.object({ rooms: count });
/** How many rooms were marked read. */
export type ReadAllAnswer = z.infer<typeof ReadAllAnswer>;

/** The body of PUT /api/chat/messages/:id: the new text, as typed. Only your own message, within 5 minutes. */
export const ChatEditRequest = z.object({ text: typed });
/** A chat message's new text. */
export type ChatEditRequest = z.infer<typeof ChatEditRequest>;

/** The answer of PUT /api/chat/messages/:id. */
export const ChatEditAnswer = z.object({
  /** When it was edited; null: the text didn't change. */
  editedAt: time.nullable(),
});
/** When a message was edited (null: the text didn't change). */
export type ChatEditAnswer = z.infer<typeof ChatEditAnswer>;

/** The body of PUT /api/chat/messages/:id/hidden: hide (true) or show (false) a message. The game's editors only. */
export const ChatHideRequest = z.object({ hidden: z.boolean() });
/** Whether to hide a message. */
export type ChatHideRequest = z.infer<typeof ChatHideRequest>;
/** The answer of PUT /api/chat/messages/:id/hidden: whether the message is now hidden. */
export const ChatHideAnswer = ChatHideRequest;
/** Whether a message is now hidden. */
export type ChatHideAnswer = ChatHideRequest;

/** The body of PUT /api/chat/messages/:id/reactions: add or take back your reaction with one emoji. */
export const ChatReactRequest = z.object({
  /** One emoji (skin tones, flags and joined emoji count as one). */
  emoji: z.string().refine(isReactionEmoji, 'one emoji'),
  /** true: add your reaction; false: take it back. */
  on: z.boolean(),
});
/** A reaction to add or take back. */
export type ChatReactRequest = z.infer<typeof ChatReactRequest>;

/** The answer of PUT /api/chat/messages/:id/reactions: the message's reactions now. */
export const ChatReactAnswer = z.object({ reactions: z.array(ChatReaction) });
/** A message's reactions after a change. */
export type ChatReactAnswer = z.infer<typeof ChatReactAnswer>;

/** The query of GET /api/games/:id/chat/search: the text to find and paging. */
export const ChatSearchQuery = z.object({
  /** 2 to 100 characters; % and _ are taken literally. */
  q: z.string().trim().min(2).max(100),
  /** Older than this result (the last of the previous page). */
  before: queryId.optional(),
  /** How many results, 1-100. */
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).optional(),
});
/** A chat search: text to find (2-100 characters) and paging. */
export interface ChatSearchQuery {
  /** The text to find, 2-100 characters. */
  q: string;
  /** Only results older than this message id (the last of the previous page). */
  before?: number;
  /** How many results, 1-100. */
  limit?: number;
}
