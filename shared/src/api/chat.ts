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
// Errors (docs/rebuild/api.md): 404 not_allowed for a room, thread or message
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

export const PostLimit = z.object({
  /** 'room': the room's limit, shared by its members; 'you': your own. */
  scope: z.enum(['room', 'you']),
  max: z.number().int(),
  remaining: z.number().int(),
});
export type PostLimit = z.infer<typeof PostLimit>;

export const ChatRoom = z.object({
  roomId: id,
  gameId: id,
  gameTitle: z.string(),
  roomName: z.string(),
  member: z.boolean(),
  /** Your read window; both null: the whole room. readsUntil null alone: still open. */
  readsFrom: time.nullable(),
  readsUntil: time.nullable(),
  /** Your alias here; null under your own name or when hidden. */
  myAlias: z.string().nullable(),
  hidden: z.boolean(),
  /** Someone in the room posts under an alias. */
  masked: z.boolean(),
  cannotPostReason: CannotPostReason.nullable(),
  postLimit: PostLimit.nullable(),
  /** The newest main-flow message you've read; null: none, or no place in the room. */
  lastReadId: count.nullable(),
  unreadCount: count.nullable(),
  threadUnreadCount: count.nullable(),
  lastMessageId: id.nullable(),
  lastMessageAt: time.nullable(),
});
export type ChatRoom = z.infer<typeof ChatRoom>;

export const ChatMember = z.object({
  name: z.string(),
  color: z.string(),
  mine: z.boolean(),
  /** "Bob (replacing Alice)": Alice; only under no alias. */
  replacing: z.string().nullable(),
});
export type ChatMember = z.infer<typeof ChatMember>;

export const ChatRoomDetail = z.object({ room: ChatRoom, members: z.array(ChatMember) });
export type ChatRoomDetail = z.infer<typeof ChatRoomDetail>;

export const ChatReaction = z.object({
  emoji: z.string(),
  count: count,
  /** The names the room shows for who reacted, oldest first. */
  names: z.array(z.string()),
  mine: z.boolean(),
});
export type ChatReaction = z.infer<typeof ChatReaction>;

export const QuotedMessage = z.object({
  id,
  /** False when you may not read it: then no author or text. */
  available: z.boolean(),
  authorName: z.string().nullable(),
  message: z.string().nullable(),
});

export const ChatMessage = z.object({
  id,
  postTime: time,
  /** Cleaned HTML: render with the safe renderer. Null: hidden by the moderator (and you aren't an editor). */
  message: z.string().nullable(),
  sender: ChatSender,
  authorName: z.string().nullable(),
  authorColor: z.string(),
  /** /avatars/… under the author's own name only, never an alias. */
  avatar: z.string().nullable(),
  hidden: z.boolean(),
  editedAt: time.nullable(),
  versionsAvailable: z.boolean(),
  replyTo: QuotedMessage.nullable(),
  /** Main flow: replies in its thread you may read; null for a thread reply. */
  replyCount: count.nullable(),
  lastReplyAt: time.nullable(),
  reactions: z.array(ChatReaction),
  mentionsMe: z.boolean(),
});
export type ChatMessage = z.infer<typeof ChatMessage>;

export const ChatPhase = z.object({ phase: z.enum(['day', 'night']), day: z.number().int().positive(), startedAt: time });
export type ChatPhase = z.infer<typeof ChatPhase>;

export const ChatThread = z.object({
  rootId: id,
  roomId: id,
  roomName: z.string(),
  gameId: id,
  gameTitle: z.string(),
  rootAuthor: z.string().nullable(),
  rootMessage: z.string().nullable(),
  rootHidden: z.boolean(),
  replyCount: count,
  unreadCount: count,
  lastReplyAt: time.nullable(),
});
export type ChatThread = z.infer<typeof ChatThread>;

export const ChatMessageVersion = z.object({ message: z.string(), replacedAt: time });
export type ChatMessageVersion = z.infer<typeof ChatMessageVersion>;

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
export type ChatSearchResult = z.infer<typeof ChatSearchResult>;

export const ReadState = z.object({
  /** Null when you have no place in the room (or aren't in the thread): nothing changed. */
  lastReadId: count.nullable(),
  unreadCount: count.nullable(),
});
export type ReadState = z.infer<typeof ReadState>;

/** The most messages one page returns. */
export const PAGE_MAX = 100;

/** Paging by id: before (older than), after (newer than), limit (1-100). */
export const MessagePageQuery = z.object({
  before: queryId.optional(),
  after: queryId.optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).optional(),
});
export interface MessagePageQuery {
  before?: number;
  after?: number;
  limit?: number;
}

/** The longest message, typed (the old site's TEXT column held 65,535 bytes). */
export const MESSAGE_MAX = 65_535;

const typed = z.string().max(MESSAGE_MAX);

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
export type ChatPostRequest = z.infer<typeof ChatPostRequest>;

export const ChatPostAnswer = z.object({ id });
export type ChatPostAnswer = z.infer<typeof ChatPostAnswer>;

export const ReadRequest = z.object({
  /** Read up to this message; omitted or null: everything you may read. */
  upTo: id.nullable().optional(),
});
export type ReadRequest = z.infer<typeof ReadRequest>;

export const ReadAllAnswer = z.object({ rooms: count });
export type ReadAllAnswer = z.infer<typeof ReadAllAnswer>;

export const ChatEditRequest = z.object({ text: typed });
export type ChatEditRequest = z.infer<typeof ChatEditRequest>;

export const ChatEditAnswer = z.object({
  /** When it was edited; null: the text didn't change. */
  editedAt: time.nullable(),
});
export type ChatEditAnswer = z.infer<typeof ChatEditAnswer>;

export const ChatHideRequest = z.object({ hidden: z.boolean() });
export type ChatHideRequest = z.infer<typeof ChatHideRequest>;
export const ChatHideAnswer = ChatHideRequest;
export type ChatHideAnswer = ChatHideRequest;

export const ChatReactRequest = z.object({
  /** One emoji (skin tones, flags and joined emoji count as one). */
  emoji: z.string().refine(isReactionEmoji, 'one emoji'),
  /** true: add your reaction; false: take it back. */
  on: z.boolean(),
});
export type ChatReactRequest = z.infer<typeof ChatReactRequest>;

export const ChatReactAnswer = z.object({ reactions: z.array(ChatReaction) });
export type ChatReactAnswer = z.infer<typeof ChatReactAnswer>;

export const ChatSearchQuery = z.object({
  /** 2 to 100 characters; % and _ are taken literally. */
  q: z.string().trim().min(2).max(100),
  /** Older than this result (the last of the previous page). */
  before: queryId.optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).optional(),
});
export interface ChatSearchQuery {
  q: string;
  before?: number;
  limit?: number;
}
