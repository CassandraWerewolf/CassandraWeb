// The chat rules, as the API uses them. The rules live in SQL
// (sql/procedures/chat/, ported from werewolf/php/chat_rules.php and
// werewolf/api/_chat.php): who may read a room and through which window,
// why someone can't post, the members a viewer is shown, and posting with
// its post limits. This module calls them as the logged-in user (from the
// auth hook, never an id the browser sent) and checks their answers' shapes.
//
// A refusal comes back as ProcRefusal: 'not_allowed' (no such room, or you
// may not read it: the same answer for both, 403), 'empty_message' (400), or
// a CannotPostReason (403 with the reason). The endpoints arrive in phase 5.

import { CannotPostReason, ChatSender } from 'cassy-shared/chat';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';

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
});

const MemberRow = z.object({ name: z.string(), color: z.string(), mine: flag });

const MessageRow = z.object({
  id: z.number(),
  post_time: time,
  message: z.string(),
  sender: ChatSender,
  author_name: z.string().nullable(),
  author_color: z.string(),
  avatar: z.string().nullable(),
});

export interface PostLimit {
  /** 'room': the room's limit, shared by its members; 'you': your own. */
  scope: 'room' | 'you';
  max: number;
  remaining: number;
}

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
}

export interface ChatMember {
  name: string;
  color: string;
  mine: boolean;
}

export interface ChatMessageRow {
  id: number;
  postTime: string;
  /** Cleaned HTML: render it with the safe renderer, never as raw HTML. */
  message: string;
  sender: ChatSender;
  /** Null for a hidden member. */
  authorName: string | null;
  authorColor: string;
  /** The BGG avatar file, only under the author's own name (never an alias). */
  avatar: string | null;
}

function toRoom(row: unknown): ChatRoomView {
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
  };
}

function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to use the chat.');
  return auth.user.id;
}

/** The chat list: your rooms in running games, and every room of the games you moderate. */
export async function chatRoomList(auth: RequestAuth): Promise<ChatRoomView[]> {
  const rows = await callProc(auth.account, 'chat_rooms_view', [requireUser(auth), null]);
  return rows.map(toRoom);
}

/** One room as you see it. Refuses (ProcRefusal not_allowed) a room you may not read. */
export async function chatRoom(auth: RequestAuth, roomId: number): Promise<ChatRoomView> {
  const rows = await callProc(auth.account, 'chat_rooms_view', [requireUser(auth), roomId]);
  return toRoom(rows[0]);
}

/** The members you're shown in a room. */
export async function chatMembers(auth: RequestAuth, roomId: number): Promise<ChatMember[]> {
  const rows = await callProc(auth.account, 'chat_members', [requireUser(auth), roomId]);
  return rows.map((row) => MemberRow.parse(row));
}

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
  return rows.map((row) => {
    const m = MessageRow.parse(row);
    return {
      id: m.id,
      postTime: m.post_time,
      message: m.message,
      sender: m.sender,
      authorName: m.author_name,
      authorColor: m.author_color,
      avatar: m.avatar,
    };
  });
}

/** Posts `html` (already through chatMarkup and safeHtml); returns the new message's id. */
export async function chatPost(auth: RequestAuth, roomId: number, html: string): Promise<number> {
  const rows = await callProc(auth.account, 'chat_post', [requireUser(auth), roomId, html]);
  return z.object({ message_id: z.number() }).parse(rows[0]).message_id;
}
