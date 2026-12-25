// Chat as a Pinia store, one per tab, for both apps (phase 8.3; the mobile app's
// own until then, and the desktop chat's in step 7.5): your rooms, the messages of
// the rooms and threads you have opened, sending (safe to retry), read pointers,
// reactions, edits, and who is typing. The live stream (liveStore.ts) hands it
// each new, edited or reacted-to line, read pointers from your other devices,
// typing, and resets, so the room list, an unread badge and an open room follow
// without asking. It holds data only: each app draws it its own way.
import { useQuery, useQueryCache } from '@pinia/colada';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { PAGE_MAX, type ChatMessage, type ChatRoom } from '../api/index.ts';
import type { LiveEventData } from '../api/live.ts';
import {
  ApiError,
  chatEdit,
  chatMarkRead,
  chatMessages,
  chatPost,
  chatReact,
  chatThreadMarkRead,
  chatThreadMessages,
} from '../client/index.ts';
import { useLiveStore } from './liveStore.ts';
import { chatRoomsQuery, meQuery } from './queries.ts';

/** When opening a room, load back at most this many messages to reach your first unread one. */
const OPEN_MAX_MESSAGES = 500;
/** A typing note shows this long unless another arrives (the server passes one every 2 s at most). */
const TYPING_MS = 6000;

/** Someone typing in a room, as the live stream said. */
export interface Typist {
  name: string;
  color: string | null;
  /** When the note runs out (ms since 1970). */
  until: number;
}

/** A new id for a message being sent: a resend with it never posts twice. (Not crypto.randomUUID: http pages lack it.) */
const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Adds messages to a list by id, keeping it in id order and taking the newer copy of any it already has. */
function merge(list: ChatMessage[], more: ChatMessage[]): ChatMessage[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of more) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * Chat: your rooms (GET /api/chat/rooms, `chatRoomsQuery`, once someone is logged
 * in), the messages of the rooms and threads you have opened, and who is typing
 * (see the top of this file).
 */
export const useChatStore = defineStore('chat', () => {
  const queryCache = useQueryCache();
  const me = useQuery(meQuery);
  const roomsQuery = useQuery(() => ({ ...chatRoomsQuery, enabled: !!me.data.value }));

  const rooms = computed<ChatRoom[]>(() => roomsQuery.data.value ?? []);
  const loaded = computed(() => roomsQuery.data.value !== undefined);
  /** Why the room list didn't load, as a sentence, or null. */
  const error = computed(() => roomsQuery.error.value?.message ?? null);

  /** Each opened room's main flow, oldest first. */
  const messagesByRoom = ref<Record<number, ChatMessage[]>>({});
  /** Whether a room has older messages than those loaded (scroll up for more). */
  const hasOlder = ref<Record<number, boolean>>({});
  /** Each opened thread: its first message, then its replies. */
  const threads = ref<Record<number, ChatMessage[]>>({});
  /** The room on screen (set by the room screen): new lines there count as read. */
  const viewing = ref<number | null>(null);
  /** Who is typing, by room. */
  const typing = ref<Record<number, Typist[]>>({});

  const isUnread = (r: ChatRoom) => (r.unreadCount ?? 0) > 0 || (r.threadUnreadCount ?? 0) > 0;
  /** The chat badge: rooms with something unread (in the room or in your threads there). */
  const unreadRoomCount = computed(() => rooms.value.filter(isUnread).length);
  /** Unread rooms first, then the most recent activity. */
  const sortedRooms = computed(() =>
    [...rooms.value].sort(
      (a, b) => Number(isUnread(b)) - Number(isUnread(a)) || (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''),
    ),
  );
  const roomById = (id: number): ChatRoom | undefined => rooms.value.find((r) => r.roomId === id);

  /** Changes one room in the cached list (no fetch). */
  function patchRoom(roomId: number, change: (r: ChatRoom) => ChatRoom) {
    const list = roomsQuery.data.value;
    if (!list) return;
    queryCache.setQueryData(
      chatRoomsQuery.key,
      list.map((r) => (r.roomId === roomId ? change(r) : r)),
    );
  }

  /** Loads the room list again (pull to refresh, or a room the list doesn't know yet). */
  async function load(): Promise<void> {
    await roomsQuery.refetch();
  }

  /**
   * Loads a room's newest messages. With `lastReadId`, keeps loading older pages
   * until the first unread message is in, so the room can open there (up to
   * OPEN_MAX_MESSAGES).
   */
  async function loadMessages(roomId: number, lastReadId: number | null = null): Promise<void> {
    let list = await chatMessages(roomId, { limit: PAGE_MAX });
    let more = list.length === PAGE_MAX;
    while (more && lastReadId !== null && list.length < OPEN_MAX_MESSAGES && list[0] && list[0].id > lastReadId) {
      const older = await chatMessages(roomId, { before: list[0].id, limit: PAGE_MAX });
      more = older.length === PAGE_MAX;
      list = [...older, ...list];
    }
    messagesByRoom.value[roomId] = list;
    hasOlder.value[roomId] = more;
  }

  /** Loads the page before the oldest message shown. Returns whether still older ones remain. */
  async function loadOlder(roomId: number): Promise<boolean> {
    const list = messagesByRoom.value[roomId] ?? [];
    const first = list[0];
    if (!first || hasOlder.value[roomId] === false) return false;
    const older = await chatMessages(roomId, { before: first.id, limit: PAGE_MAX });
    messagesByRoom.value[roomId] = merge(older, messagesByRoom.value[roomId] ?? []);
    hasOlder.value[roomId] = older.length === PAGE_MAX;
    return hasOlder.value[roomId];
  }

  /** Fetches what a room has after its newest loaded message (the stream was down, or you just posted). */
  async function catchUp(roomId: number): Promise<void> {
    const list = messagesByRoom.value[roomId];
    if (!list) return;
    const last = list.at(-1)?.id;
    const newer = await chatMessages(roomId, last === undefined ? { limit: PAGE_MAX } : { after: last, limit: PAGE_MAX });
    messagesByRoom.value[roomId] = merge(messagesByRoom.value[roomId] ?? [], newer);
  }

  /** Moves your read pointer in a room (up to a message, or to the end). */
  async function markRead(roomId: number, upTo?: number): Promise<void> {
    const state = await chatMarkRead(roomId, upTo);
    patchRoom(roomId, (r) => ({ ...r, lastReadId: state.lastReadId, unreadCount: state.unreadCount }));
  }

  /** Loads a thread: its first message, then its replies. */
  async function loadThread(root: number): Promise<void> {
    threads.value[root] = await chatThreadMessages(root, { limit: PAGE_MAX });
  }

  /** Moves your read pointer in a thread to its end; the room list's thread count follows. */
  async function markThreadRead(root: number): Promise<void> {
    await chatThreadMarkRead(root);
    await load();
  }

  /**
   * Posts a message as typed, in the room or in a thread. A resend after a
   * dropped connection uses the same client id, so it never posts twice. The
   * message itself arrives on the live stream; it is also fetched here, in case
   * the stream is down.
   */
  async function send(roomId: number, text: string, options: { replyTo?: number; threadRoot?: number } = {}): Promise<void> {
    const request = { text, clientId: newClientId(), ...options };
    let id: number;
    try {
      id = (await chatPost(roomId, request)).id;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 0) throw e;
      id = (await chatPost(roomId, request)).id; // once more: the first may have arrived
    }
    if (options.threadRoot !== undefined) {
      if (!threads.value[options.threadRoot]?.some((m) => m.id === id)) await loadThread(options.threadRoot);
    } else if (!messagesByRoom.value[roomId]?.some((m) => m.id === id)) {
      await catchUp(roomId);
    }
    // Posting also moves your read pointer, and a limit may have counted down.
    void load();
  }

  /** Replaces one message wherever it is loaded (an edit, a reaction, hidden or shown). */
  function replace(message: ChatMessage) {
    for (const list of [...Object.values(messagesByRoom.value), ...Object.values(threads.value)]) {
      const i = list.findIndex((m) => m.id === message.id);
      if (i >= 0) list[i] = message;
    }
  }

  /** Adds or takes back your reaction; the answer brings the message's reactions now. */
  async function react(message: ChatMessage, emoji: string, on: boolean): Promise<void> {
    const { reactions } = await chatReact(message.id, { emoji, on });
    replace({ ...message, reactions });
  }

  /** Changes your own message's text (within 5 minutes); the stream brings the new text. */
  async function edit(roomId: number, message: ChatMessage, text: string): Promise<void> {
    const { editedAt } = await chatEdit(message.id, text);
    if (editedAt === null) return;
    // In case the stream is down: fetch the message as it is now.
    const [now] = await chatMessages(roomId, { after: message.id - 1, before: message.id + 1 });
    if (now?.id === message.id) replace(now);
  }

  /** A chat line from the live stream: new, edited, reacted to or hidden. */
  function receive(event: LiveEventData<'chat'>) {
    const { kind, roomId, rootId, message, root } = event;
    if (roomId === null) return;
    if (kind !== 'message') {
      replace(message);
      return;
    }
    if (rootId !== null) {
      // A thread reply: into the thread if it's open; its first message's count changes.
      const thread = threads.value[rootId];
      if (thread) threads.value[rootId] = merge(thread, [message]);
      if (root) replace(root);
      void load(); // the thread unread count is the server's to work out
      return;
    }
    const list = messagesByRoom.value[roomId];
    if (list) messagesByRoom.value[roomId] = merge(list, [message]);
    typing.value[roomId] = (typing.value[roomId] ?? []).filter((t) => t.name !== message.authorName);
    if (!roomById(roomId)) {
      void load(); // a room the list doesn't have yet: you were just added
      return;
    }
    const counts = message.sender !== 'me' && viewing.value !== roomId;
    patchRoom(roomId, (r) => ({
      ...r,
      lastMessage: message,
      lastMessageId: message.id,
      lastMessageAt: message.postTime,
      unreadCount: r.unreadCount === null ? null : counts ? r.unreadCount + 1 : r.unreadCount,
    }));
  }

  /** Someone is typing in the room on screen (the live stream sends typing for that room only). */
  function typed(event: LiveEventData<'typing'>) {
    const until = Date.now() + TYPING_MS;
    const others = (typing.value[event.roomId] ?? []).filter((t) => t.name !== event.name && t.until > Date.now());
    typing.value[event.roomId] = [...others, { name: event.name, color: event.color, until }];
    setTimeout(() => {
      typing.value[event.roomId] = (typing.value[event.roomId] ?? []).filter((t) => t.until > Date.now());
    }, TYPING_MS + 50);
  }

  // The stream's chat events (cassy-shared/queries liveStore.ts).
  const live = useLiveStore();
  live.on('chat', receive);
  live.on('typing', typed);
  live.on('read', (d) => {
    // Your read pointer moved on another device: the counts are the server's to work out.
    if (d.roomId !== viewing.value) void load();
  });
  live.on('reset', () => {
    if (viewing.value !== null) void loadMessages(viewing.value);
  });

  return {
    rooms,
    loaded,
    error,
    messagesByRoom,
    hasOlder,
    threads,
    viewing,
    typing,
    unreadRoomCount,
    sortedRooms,
    roomById,
    load,
    loadMessages,
    loadOlder,
    catchUp,
    markRead,
    loadThread,
    markThreadRead,
    send,
    react,
    edit,
    receive,
    typed,
  };
});
