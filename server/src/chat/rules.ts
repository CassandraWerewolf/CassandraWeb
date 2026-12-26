// The chat rules, as the API uses them. The rules live in SQL
// (sql/procedures/chat/, ported from werewolf/php/chat_rules.php and
// werewolf/api/_chat.php): who may read a room and through which window,
// why someone can't post, the members a viewer is shown, and posting with
// its post limits. This module calls them as the logged-in user (from the
// auth hook, never an id the browser sent) and checks their answers' shapes.
//
// A refusal comes back as ProcRefusal: 'not_allowed' (no such room or
// message, or you may not read it: the same answer for both), 'not_found'
// (a message outside your read window or another flow), and the others
// src/api/refusals.ts lists with the status each answers.
// The endpoints: src/api/routes/chat.ts (step 5.1).

import { CannotPostReason, ChatSender, chatMarkup, markMentions } from 'cassy-shared/chat';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { avatarUrl } from '../avatars/names.ts';
import { callProc } from '../db/callProc.ts';
import { safeHtml } from '../html/safeHtml.ts';
import { bareImages } from '../images/external.ts';
import { PermissionDenied } from '../permissions.ts';

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
const time = z.string();

const RoomRow = z.object({
  room_id: z.number(),
  game_id: z.number(),
  game_title: z.string(),
  room_name: z.string(),
  member: flag,
  reads_from: time.nullable(),
  reads_until: time.nullable(),
  my_alias: z.string().nullable(),
  hidden: flag,
  masked: flag,
  cannot_post_reason: CannotPostReason.nullable(),
  post_limit_scope: z.enum(['room', 'you']).nullable(),
  post_limit_max: z.number().nullable(),
  post_limit_remaining: z.coerce.number().nullable(),
  last_read_id: z.number().nullable(),
  unread_count: z.coerce.number().nullable(),
  thread_unread_count: z.coerce.number().nullable(),
  last_message_id: z.number().nullable(),
  last_message_at: time.nullable(),
});

const MemberRow = z.object({ name: z.string(), color: z.string(), mine: flag, replacing: z.string().nullable() });

const ReactionJson = z.array(
  z.object({ emoji: z.string(), count: z.number(), names: z.array(z.string()), mine: z.coerce.number().transform((n) => n === 1) }),
);
/** chat_reactions_json: a JSON array, or NULL for none. */
const reactionsColumn = z
  .string()
  .nullable()
  .transform((text) => (text === null ? [] : ReactionJson.parse(JSON.parse(text))));

const MessageRow = z.object({
  id: z.number(),
  post_time: time,
  message: z.string().nullable(),
  sender: ChatSender,
  author_name: z.string().nullable(),
  author_color: z.string(),
  avatar: z.string().nullable(),
  hidden: flag,
  edited_at: time.nullable(),
  versions_available: flag,
  reply_to_id: z.number().nullable(),
  reply_to_available: flag,
  reply_to_author: z.string().nullable(),
  reply_to_message: z.string().nullable(),
  reply_count: z.coerce.number().nullable(),
  last_reply_at: time.nullable(),
  reactions: reactionsColumn,
  mentions_me: flag,
});

const ThreadRow = z.object({
  root_id: z.number(),
  room_id: z.number(),
  room_name: z.string(),
  game_id: z.number(),
  game_title: z.string(),
  root_author: z.string().nullable(),
  root_message: z.string().nullable(),
  root_hidden: flag,
  reply_count: z.coerce.number(),
  unread_count: z.coerce.number(),
  last_reply_at: time.nullable(),
});

/** A posting limit that applies to you in a room and what is left of it. */
export interface PostLimit {
  /** 'room': the room's limit, shared by its members; 'you': your own. */
  scope: 'room' | 'you';
  max: number;
  remaining: number;
}

/** A chat room as the logged-in user sees it (chat_rooms_view). */
export interface ChatRoomView {
  roomId: number;
  gameId: number;
  gameTitle: string;
  roomName: string;
  member: boolean;
  /** Your read window (UTC ISO); both null: you read the whole room. readsUntil null alone: still open. */
  readsFrom: string | null;
  readsUntil: string | null;
  /** Your alias here; null under your own name or when hidden. */
  myAlias: string | null;
  hidden: boolean;
  /** Someone in the room posts under an alias. */
  masked: boolean;
  cannotPostReason: CannotPostReason | null;
  postLimit: PostLimit | null;
  /** Your read pointer: the newest main-flow message you've read. Null: none, or no place in the room. */
  lastReadId: number | null;
  /** Main-flow messages after it inside your read window; null with no place in the room. */
  unreadCount: number | null;
  /** Unread replies in the threads you're in; null with no place in the room. */
  threadUnreadCount: number | null;
  /** The newest main-flow message you may read. */
  lastMessageId: number | null;
  lastMessageAt: string | null;
  /** That message as you see it (the list's preview), or null for an empty room. */
  lastMessage: ChatMessageRow | null;
}

/** A room member as the room shows them to the viewer (chat_members). */
export interface ChatMember {
  name: string;
  color: string;
  mine: boolean;
  /** A seat under no alias whose first player was replaced: that player's name ("Bob (replacing Alice)"). */
  replacing: string | null;
}

/** A chat message as the viewer sees it (chat_message_rows). */
export interface ChatMessageRow {
  id: number;
  postTime: string;
  /**
   * Cleaned HTML: render it with the safe renderer, never as raw HTML.
   * Null when a moderator hid it and you aren't an editor of the game.
   */
  message: string | null;
  sender: ChatSender;
  /** Null for a hidden member, and for a hidden message unless you're an editor. */
  authorName: string | null;
  authorColor: string;
  /** The BGG avatar's link (/avatars/...), only under the author's own name (never an alias). */
  avatar: string | null;
  /** A moderator hid it: show "hidden by the moderator" (editors still get the text). */
  hidden: boolean;
  /** When it was last edited (show "edited"); null: never. */
  editedAt: string | null;
  /** You may see its earlier versions (chatMessageVersions). */
  versionsAvailable: boolean;
  /** The quoted message, or null. */
  replyTo: QuotedMessage | null;
  /** Main flow: replies in its thread you may read (0: none). Null for a thread reply. */
  replyCount: number | null;
  lastReplyAt: string | null;
  /** Oldest emoji first. */
  reactions: ChatReaction[];
  /** It mentions you (your place, or a seat you hold now). */
  mentionsMe: boolean;
}

/** The message a chat line quotes, as far as the viewer may read it. */
export interface QuotedMessage {
  id: number;
  /** False when you may not read it (outside your window, or hidden): then no author or text. */
  available: boolean;
  authorName: string | null;
  /** Cleaned HTML. */
  message: string | null;
}

/** One emoji's reactions on a message. */
export interface ChatReaction {
  emoji: string;
  count: number;
  /** The names the room shows for who reacted, oldest first. */
  names: string[];
  mine: boolean;
}

/** A thread the viewer is in (chat_threads). */
export interface ChatThread {
  rootId: number;
  roomId: number;
  roomName: string;
  gameId: number;
  gameTitle: string;
  rootAuthor: string | null;
  /** Cleaned HTML of the thread's first message; null when hidden and you aren't an editor. */
  rootMessage: string | null;
  rootHidden: boolean;
  replyCount: number;
  unreadCount: number;
  lastReplyAt: string | null;
}

/** A chat_rooms_view row as a {@link ChatRoomView}. */
function toRoom(row: unknown): Omit<ChatRoomView, 'lastMessage'> {
  const r = RoomRow.parse(row);
  return {
    roomId: r.room_id,
    gameId: r.game_id,
    gameTitle: r.game_title,
    roomName: r.room_name,
    member: r.member,
    readsFrom: r.reads_from,
    readsUntil: r.reads_until,
    myAlias: r.my_alias,
    hidden: r.hidden,
    masked: r.masked,
    cannotPostReason: r.cannot_post_reason,
    postLimit:
      r.post_limit_scope === null
        ? null
        : { scope: r.post_limit_scope, max: r.post_limit_max ?? 0, remaining: r.post_limit_remaining ?? 0 },
    lastReadId: r.last_read_id,
    unreadCount: r.unread_count,
    threadUnreadCount: r.thread_unread_count,
    lastMessageId: r.last_message_id,
    lastMessageAt: r.last_message_at,
  };
}

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to use the chat.');
  return auth.user.id;
}

/**
 * Adds a room's newest main-flow message, read as the viewer through
 * chat_messages, so the preview follows the same rules as the room itself:
 * your read window, a hidden message's missing text and author, the name
 * the room shows (an alias, never a picture under one).
 *
 * @param auth - the viewer
 * @param room - the room, with the id of its newest message you may read
 * @returns the room with its `lastMessage`
 */
async function withPreview(auth: RequestAuth, room: Omit<ChatRoomView, 'lastMessage'>): Promise<ChatRoomView> {
  if (room.lastMessageId === null) return { ...room, lastMessage: null };
  const [message] = await chatMessages(auth, room.roomId, { beforeId: room.lastMessageId + 1, limit: 1 });
  return { ...room, lastMessage: message ?? null };
}

/**
 * The chat list: your rooms in running games, and every room of the games you moderate.
 *
 * @param auth - the viewer
 * @returns the rooms, each with its newest message as you see it
 */
export async function chatRoomList(auth: RequestAuth): Promise<ChatRoomView[]> {
  const rows = await callProc(auth.account, 'chat_rooms_view', [requireUser(auth), null]);
  return Promise.all(rows.map((row) => withPreview(auth, toRoom(row))));
}

/**
 * One room as you see it.
 *
 * @param auth - the viewer
 * @param roomId - the room
 * @returns the room, with its newest message as you see it
 * @throws ProcRefusal not_allowed - a room you may not read
 */
export async function chatRoom(auth: RequestAuth, roomId: number): Promise<ChatRoomView> {
  const rows = await callProc(auth.account, 'chat_rooms_view', [requireUser(auth), roomId]);
  return withPreview(auth, toRoom(rows[0]));
}

/** The members you're shown in a room. */
export async function chatMembers(auth: RequestAuth, roomId: number): Promise<ChatMember[]> {
  const rows = await callProc(auth.account, 'chat_members', [requireUser(auth), roomId]);
  return rows.map((row) => MemberRow.parse(row));
}

/** Which messages to fetch: newer than afterId, older than beforeId, at most limit (each optional). */
export interface MessageRange {
  afterId?: number | null;
  beforeId?: number | null;
  limit?: number | null;
}

/** A room's messages inside your read window, oldest first. */
export async function chatMessages(auth: RequestAuth, roomId: number, range: MessageRange = {}): Promise<ChatMessageRow[]> {
  const rows = await callProc(auth.account, 'chat_messages', [
    requireUser(auth),
    roomId,
    range.afterId ?? null,
    range.beforeId ?? null,
    range.limit ?? null,
  ]);
  return rows.map(toMessage);
}

/** One chat_message_rows row (chat_messages, chat_thread_messages, live_message) as the API sends it. */
export function toMessage(row: unknown): ChatMessageRow {
  const m = MessageRow.parse(row);
  return {
    id: m.id,
    postTime: m.post_time,
    message: m.message,
    sender: m.sender,
    authorName: m.author_name,
    authorColor: m.author_color,
    avatar: avatarUrl(m.avatar),
    hidden: m.hidden,
    editedAt: m.edited_at,
    versionsAvailable: m.versions_available,
    replyTo:
      m.reply_to_id === null
        ? null
        : { id: m.reply_to_id, available: m.reply_to_available, authorName: m.reply_to_author, message: m.reply_to_message },
    replyCount: m.reply_count,
    lastReplyAt: m.last_reply_at,
    reactions: m.reactions,
    mentionsMe: m.mentions_me,
  };
}

/** A thread you may read: its first message, then its replies, oldest first. */
export async function chatThreadMessages(auth: RequestAuth, rootId: number, range: MessageRange = {}): Promise<ChatMessageRow[]> {
  const rows = await callProc(auth.account, 'chat_thread_messages', [
    requireUser(auth),
    rootId,
    range.afterId ?? null,
    range.beforeId ?? null,
    range.limit ?? null,
  ]);
  return rows.map(toMessage);
}

/** The threads you're in, in running games' rooms you may read; the most recent reply first. */
export async function chatThreads(auth: RequestAuth): Promise<ChatThread[]> {
  const rows = await callProc(auth.account, 'chat_threads', [requireUser(auth)]);
  return rows.map((row) => {
    const t = ThreadRow.parse(row);
    return {
      rootId: t.root_id,
      roomId: t.room_id,
      roomName: t.room_name,
      gameId: t.game_id,
      gameTitle: t.game_title,
      rootAuthor: t.root_author,
      rootMessage: t.root_message,
      rootHidden: t.root_hidden,
      replyCount: t.reply_count,
      unreadCount: t.unread_count,
      lastReplyAt: t.last_reply_at,
    };
  });
}

/** Options for posting a chat message. */
export interface PostOptions {
  /** The app's id for this message: a resend with it returns the first copy. */
  clientId?: string | null;
  /** A message to quote, in the same flow. */
  replyToId?: number | null;
  /** The thread to reply in (its first message); omitted: the main flow. */
  threadRootId?: number | null;
  /** The display names mentioned (markMentions); the database keeps only the room's visible members. */
  mentions?: readonly string[];
}

/** Posts `html` (already through chatMarkup, safeHtml and markMentions); returns the message's id. */
export async function chatPost(auth: RequestAuth, roomId: number, html: string, options: PostOptions = {}): Promise<number> {
  const rows = await callProc(auth.account, 'chat_post', [
    requireUser(auth),
    roomId,
    html,
    options.clientId ?? null,
    options.replyToId ?? null,
    options.threadRootId ?? null,
    options.mentions && options.mentions.length > 0 ? JSON.stringify(options.mentions) : null,
  ]);
  return z.object({ message_id: z.number() }).parse(rows[0]).message_id;
}

/** Adds your reaction (on) or takes it back; returns the message's reactions as you now see them. */
export async function chatReact(auth: RequestAuth, messageId: number, emoji: string, on: boolean): Promise<ChatReaction[]> {
  const rows = await callProc(auth.account, 'chat_react', [requireUser(auth), messageId, emoji, on ? 1 : 0]);
  return z.object({ message_id: z.number(), reactions: reactionsColumn }).parse(rows[0]).reactions;
}

/**
 * Changes your own message's text (already through chatMarkup, safeHtml and
 * markMentions), within 5 minutes of posting. `mentions` adds mentions, never
 * removes earlier ones. Returns when it was edited; null: the text didn't change.
 */
export async function chatEdit(
  auth: RequestAuth,
  messageId: number,
  html: string,
  mentions: readonly string[] = [],
): Promise<string | null> {
  const rows = await callProc(auth.account, 'chat_edit', [
    requireUser(auth),
    messageId,
    html,
    mentions.length > 0 ? JSON.stringify(mentions) : null,
  ]);
  return z.object({ message_id: z.number(), edited_at: time.nullable() }).parse(rows[0]).edited_at;
}

/** An earlier version of an edited message. */
export interface ChatMessageVersion {
  /** Cleaned HTML. */
  message: string;
  /** When the next version replaced it. */
  replacedAt: string;
}

/** An edited message's earlier versions, oldest first: editors, or anyone once the game is Finished (not for a hidden one). */
export async function chatMessageVersions(auth: RequestAuth, messageId: number): Promise<ChatMessageVersion[]> {
  const rows = await callProc(auth.account, 'chat_message_versions', [requireUser(auth), messageId]);
  return rows.map((row) => {
    const v = z.object({ message: z.string(), replaced_at: time }).parse(row);
    return { message: v.message, replacedAt: v.replaced_at };
  });
}

/** A game's editor hides a message (on) or shows it again; returns whether it is hidden now. */
export async function chatHide(auth: RequestAuth, messageId: number, on: boolean): Promise<boolean> {
  const rows = await callProc(auth.account, 'chat_hide', [requireUser(auth), messageId, on ? 1 : 0]);
  return z.object({ message_id: z.number(), hidden: flag }).parse(rows[0]).hidden;
}

const SearchRow = z.object({
  id: z.number(),
  room_id: z.number(),
  room_name: z.string(),
  thread_root_id: z.number().nullable(),
  post_time: time,
  message: z.string(),
  sender: ChatSender,
  author_name: z.string().nullable(),
  author_color: z.string(),
  avatar: z.string().nullable(),
});

/** A chat search hit in a room the viewer may read. */
export interface ChatSearchResult {
  id: number;
  roomId: number;
  roomName: string;
  /** The thread it is in; null: the main flow. */
  threadRootId: number | null;
  postTime: string;
  /** Cleaned HTML. */
  message: string;
  sender: ChatSender;
  authorName: string | null;
  authorColor: string;
  avatar: string | null;
}

/** Paging for a chat search. */
export interface SearchRange {
  /** Only messages older than this one (the last result of the previous page). */
  beforeId?: number | null;
  /** Default 50, at most 100. */
  limit?: number | null;
}

/**
 * Searches a game's chat (its rooms and its sub-threads' rooms) for `text`,
 * newest first: its editors any time, everyone once it is Finished. Only rooms
 * and windows you may read; never a hidden message.
 */
export async function chatSearch(auth: RequestAuth, gameId: number, text: string, range: SearchRange = {}): Promise<ChatSearchResult[]> {
  const rows = await callProc(auth.account, 'chat_search', [
    requireUser(auth),
    gameId,
    text,
    range.beforeId ?? null,
    range.limit ?? null,
  ]);
  return rows.map((row) => {
    const r = SearchRow.parse(row);
    return {
      id: r.id,
      roomId: r.room_id,
      roomName: r.room_name,
      threadRootId: r.thread_root_id,
      postTime: r.post_time,
      message: r.message,
      sender: r.sender,
      authorName: r.author_name,
      authorColor: r.author_color,
      avatar: avatarUrl(r.avatar),
    };
  });
}

const ReadRow = z.object({ last_read_id: z.number().nullable(), unread_count: z.coerce.number().nullable() });

/** A read pointer after it moved, and the unread count left. */
export interface ReadState {
  /** Null when you have no place in the room (or aren't in the thread): nothing changed. */
  lastReadId: number | null;
  unreadCount: number | null;
}

/** A read procedure's row as a {@link ReadState}. */
function toReadState(row: unknown): ReadState {
  const r = ReadRow.parse(row);
  return { lastReadId: r.last_read_id, unreadCount: r.unread_count };
}

/** Moves your read pointer in a room forward to `upToId` (null: everything you may read). */
export async function chatMarkRead(auth: RequestAuth, roomId: number, upToId: number | null = null): Promise<ReadState> {
  return toReadState((await callProc(auth.account, 'chat_mark_read', [requireUser(auth), roomId, upToId]))[0]);
}

/** Moves your read pointer in a thread forward; reading a thread doesn't join you to it. */
export async function chatThreadMarkRead(auth: RequestAuth, rootId: number, upToId: number | null = null): Promise<ReadState> {
  return toReadState((await callProc(auth.account, 'chat_thread_mark_read', [requireUser(auth), rootId, upToId]))[0]);
}

/** Marks every room of a game read, threads included; returns how many rooms moved. */
export async function chatMarkAllRead(auth: RequestAuth, gameId: number): Promise<number> {
  const rows = await callProc(auth.account, 'chat_mark_all_read', [requireUser(auth), gameId]);
  return z.object({ rooms: z.coerce.number() }).parse(rows[0]).rooms;
}

/** The room a message is in, when you may read it (for an edit's mentions). Refuses not_allowed otherwise. */
export async function chatMessageRoom(auth: RequestAuth, messageId: number): Promise<number> {
  const rows = await callProc(auth.account, 'chat_message_room', [requireUser(auth), messageId]);
  return z.object({ room_id: z.number() }).parse(rows[0]).room_id;
}

/** The longest stored message: the old site's TEXT column (65,535 bytes). */
export const STORED_MAX_BYTES = 65_535;

/** A message as typed, made ready to store. */
export interface ComposedMessage {
  /** Formatted, cleaned, with mentions marked: what chat_post and chat_edit store. */
  html: string;
  /** The names it mentions. */
  mentions: string[];
}

/**
 * A message as typed, made ready to store, as the old chat did
 * (safe_html(chat_markup($text), '<a>')): the markers become HTML, the result
 * is cleaned (links kept), bare Giphy and Tenor picture addresses become the
 * pictures through our address (src/images/external.ts), then @mentions of `memberNames` (the room's
 * visible members as the poster sees them) are marked. Null: too long.
 */
export function composeMessage(text: string, memberNames: readonly string[]): ComposedMessage | null {
  const marked = markMentions(bareImages(safeHtml(chatMarkup(text), ['a'])), memberNames);
  if (Buffer.byteLength(marked.html, 'utf8') > STORED_MAX_BYTES) return null;
  return { html: marked.html, mentions: marked.names };
}

/** When one Day or Night of the game began (UTC ISO), for the chat's labels. */
export interface ChatPhaseRow {
  phase: 'day' | 'night';
  day: number;
  startedAt: string;
}

/** When each phase of the room's game began, oldest first (procedure game_phase_log). */
export async function chatPhases(auth: RequestAuth, roomId: number): Promise<ChatPhaseRow[]> {
  const rows = await callProc(auth.account, 'game_phase_log', [requireUser(auth), roomId]);
  return rows.map((row) => {
    const p = z.object({ phase: z.enum(['day', 'night']), day: z.number(), started_at: time }).parse(row);
    return { phase: p.phase, day: p.day, startedAt: p.started_at };
  });
}
