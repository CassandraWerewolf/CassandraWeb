// The chat endpoints (src/api/chat.ts has the list and the rules).
import { z } from 'zod';
import {
  ChatEditAnswer,
  ChatHideAnswer,
  ChatMessage,
  ChatMessageVersion,
  ChatPhase,
  ChatPostAnswer,
  ChatPostRequest,
  ChatReactAnswer,
  ChatReactRequest,
  ChatRoom,
  ChatRoomDetail,
  ChatSearchResult,
  ChatThread,
  ReadAllAnswer,
  ReadState,
  type ChatSearchQuery,
  type MessagePageQuery,
} from '../api/chat.ts';
import { apiCall } from './http.ts';

/** "?before=…&after=…" from the values that are set. */
function search(values: { [key: string]: string | number | undefined }): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v !== undefined) q.set(k, String(v));
  const s = q.toString();
  return s === '' ? '' : `?${s}`;
}

/** Your chat list: your rooms in running games, and every room of the running games you moderate. */
export const chatRooms = () => apiCall('GET', 'chat/rooms', undefined, z.array(ChatRoom));

/** One room as you see it, with the members you're shown. */
export const chatRoomDetail = (room: number) => apiCall('GET', `chat/rooms/${room}`, undefined, ChatRoomDetail);

/** A page of a room's main flow, oldest first. */
export const chatMessages = (room: number, page: MessagePageQuery = {}) =>
  apiCall('GET', `chat/rooms/${room}/messages${search({ ...page })}`, undefined, z.array(ChatMessage));

/** When each Day and Night of the room's game began. */
export const chatPhases = (room: number) => apiCall('GET', `chat/rooms/${room}/phases`, undefined, z.array(ChatPhase));

/** Posts a message (as typed); give clientId so a retry never posts twice. */
export const chatPost = (room: number, post: ChatPostRequest) =>
  apiCall('POST', `chat/rooms/${room}/messages`, ChatPostRequest.parse(post), ChatPostAnswer);

/** Moves your read pointer in a room (upTo omitted: everything). */
export const chatMarkRead = (room: number, upTo?: number) =>
  apiCall('PUT', `chat/rooms/${room}/read`, upTo === undefined ? {} : { upTo }, ReadState);

/** The threads you're in. */
export const chatThreads = () => apiCall('GET', 'chat/threads', undefined, z.array(ChatThread));

/** A thread: its first message, then its replies. */
export const chatThreadMessages = (root: number, page: MessagePageQuery = {}) =>
  apiCall('GET', `chat/threads/${root}/messages${search({ ...page })}`, undefined, z.array(ChatMessage));

/** Moves your read pointer in a thread (PUT /api/chat/threads/:root/read): up to `upTo`, or everything. */
export const chatThreadMarkRead = (root: number, upTo?: number) =>
  apiCall('PUT', `chat/threads/${root}/read`, upTo === undefined ? {} : { upTo }, ReadState);

/** Changes your own message's text, within 5 minutes of posting. */
export const chatEdit = (message: number, text: string) => apiCall('PUT', `chat/messages/${message}`, { text }, ChatEditAnswer);

/** A message's earlier versions (GET /api/chat/messages/:id/versions). */
export const chatMessageVersions = (message: number) =>
  apiCall('GET', `chat/messages/${message}/versions`, undefined, z.array(ChatMessageVersion));

/** A game's editor hides a message, or shows it again. */
export const chatHide = (message: number, hidden: boolean) =>
  apiCall('PUT', `chat/messages/${message}/hidden`, { hidden }, ChatHideAnswer);

/** Adds your reaction (on) or takes it back. */
export const chatReact = (message: number, react: ChatReactRequest) =>
  apiCall('PUT', `chat/messages/${message}/reactions`, ChatReactRequest.parse(react), ChatReactAnswer);

/** Marks every room of a game read. */
export const chatMarkAllRead = (game: number) => apiCall('PUT', `games/${game}/chat/read-all`, {}, ReadAllAnswer);

/** Searches a game's chat, newest first. */
export const chatSearch = (game: number, q: ChatSearchQuery) =>
  apiCall('GET', `games/${game}/chat/search${search({ q: q.q, before: q.before, limit: q.limit })}`, undefined, z.array(ChatSearchResult));
