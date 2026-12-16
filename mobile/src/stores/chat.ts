import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as api from '@/api'
import type { ChatMessage, ChatPhase, ChatRoom } from '@/api/types'
import { errorMessage } from '@/lib/errors'
import { CHAT_PAGE_SIZE } from '@/api/constants'

/** When opening a room, load back at most this many messages to reach your last-read point. */
const OPEN_MAX_MESSAGES = 500

/**
 * Chat rooms and their messages. Shared by the tab bar's badge, the room list and
 * the room screen. Live updates (poll(), run by composables/useChatPolling.ts) add
 * new messages from every room: appended to rooms already loaded, which then reopen
 * instantly, and counted in the unread badges and previews.
 */
export const useChatStore = defineStore('chat', () => {
  const rooms = ref<ChatRoom[]>([])
  const messagesByRoom = ref<Record<number, ChatMessage[]>>({})
  /** When each phase of a room's game began, for the Day/Night labels between messages. */
  const phasesByRoom = ref<Record<number, ChatPhase[]>>({})
  /** Whether a room has older messages than those loaded (scroll up for more). */
  const hasOlder = ref<Record<number, boolean>>({})
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)
  /** The room on screen, if any (set by the room screen): new messages there are marked read. */
  const viewing = ref<number | null>(null)
  /** The newest message id the updates have covered; 0 until the first ask. */
  let cursor = 0

  /** Number shown in the chat badge: rooms with at least one unread message. */
  const unreadRoomCount = computed(() => rooms.value.filter((r) => r.unread_count > 0).length)

  /** Unread rooms first, then most recent activity. */
  const sortedRooms = computed(() =>
    [...rooms.value].sort(
      (a, b) =>
        Number(b.unread_count > 0) - Number(a.unread_count > 0) ||
        (b.last_message?.post_time ?? '').localeCompare(a.last_message?.post_time ?? ''),
    ),
  )

  const roomById = (id: number): ChatRoom | undefined => rooms.value.find((r) => r.id === id)

  /** Load a room's phases. The labels are extra: on failure the room shows without them. */
  async function loadPhases(roomId: number) {
    try {
      phasesByRoom.value[roomId] = await api.getChatPhases(roomId)
    } catch {
      // Keep whatever was loaded before.
    }
  }

  async function load() {
    loading.value = true
    error.value = null
    try {
      // Where updates start, asked before the rooms so nothing falls in between.
      // (Anything counted twice is skipped by id; see take().)
      if (cursor === 0) cursor = (await api.getChatUpdates(0)).latest_id
      rooms.value = await api.getChatRooms()
      loaded.value = true
    } catch (e) {
      error.value = errorMessage(e)
    } finally {
      loading.value = false
    }
  }

  /**
   * Load a room's newest messages. With `readUpTo` (your last view), keep loading
   * older pages until the first unread message is in, so the room can open there
   * (up to OPEN_MAX_MESSAGES).
   */
  async function loadMessages(roomId: number, readUpTo: string | null = null) {
    let list = await api.getChatMessages(roomId)
    let more = list.length === CHAT_PAGE_SIZE
    while (more && readUpTo && list.length < OPEN_MAX_MESSAGES && list[0] && list[0].post_time > readUpTo) {
      const older = await api.getChatMessages(roomId, list[0].id)
      more = older.length === CHAT_PAGE_SIZE
      list = [...older, ...list]
    }
    messagesByRoom.value[roomId] = list
    hasOlder.value[roomId] = more
  }

  /** Load the page before the oldest message shown. Returns whether still older ones remain. */
  async function loadOlder(roomId: number): Promise<boolean> {
    const list = messagesByRoom.value[roomId] ?? []
    const first = list[0]
    if (!first || hasOlder.value[roomId] === false) return false
    const older = await api.getChatMessages(roomId, first.id)
    messagesByRoom.value[roomId] = [...older, ...list]
    hasOlder.value[roomId] = older.length === CHAT_PAGE_SIZE
    return hasOlder.value[roomId]
  }

  async function markRead(roomId: number) {
    const room = roomById(roomId)
    if (room) {
      room.unread_count = 0
      room.last_view = new Date().toISOString()
    }
    await api.markChatRead(roomId)
  }

  async function send(roomId: number, text: string) {
    const { message, post_limit } = await api.sendChatMessage(roomId, text)
    const list = (messagesByRoom.value[roomId] ??= [])
    // An update may already have brought it in.
    if (!list.some((m) => m.id === message.id)) list.push(message)
    const room = roomById(roomId)
    if (room) {
      room.post_limit = post_limit
      room.last_view = message.post_time
      room.last_message = message
    }
  }

  /** A message you posted elsewhere (e.g. a game action) that lands in a room. */
  function receive(message: ChatMessage) {
    messagesByRoom.value[message.room_id]?.push(message)
    const room = roomById(message.room_id)
    if (room) {
      room.last_view = message.post_time
      room.last_message = message
    }
  }

  /** One new message from the updates, for its room. Returns false for a room the list doesn't have yet. */
  function take(m: ChatMessage): boolean {
    const list = messagesByRoom.value[m.room_id]
    if (list && !list.some((x) => x.id === m.id)) list.push(m)
    const room = roomById(m.room_id)
    if (!room) return false
    // Only what's newer than the room's last message counts: the rest is already in it.
    if (m.id > (room.last_message?.id ?? 0)) {
      room.last_message = m
      // Unread counts are for rooms you're a member of (a moderator just reading has none).
      if (m.from !== 'me' && room.last_view !== null && room.id !== viewing.value) room.unread_count++
    }
    return true
  }

  let polling: Promise<void> | null = null
  /** Ask for what's new in all your rooms (never two asks at once). */
  function poll(): Promise<void> {
    polling ??= (async () => {
      try {
        if (!loaded.value) return
        const after = cursor
        const u = await api.getChatUpdates(after)
        cursor = u.latest_id
        // You had no rooms with messages, and now you do (after=0 sends no messages): load them.
        if (after === 0 && u.latest_id > 0) return await load()
        if (u.more) {
          // A long time away: start fresh rather than replay hundreds of messages.
          const open = viewing.value
          messagesByRoom.value = {}
          await load()
          if (open !== null) await loadMessages(open)
          return
        }
        let unknownRoom = false
        let newHere = false
        for (const m of u.messages) {
          if (!take(m)) unknownRoom = true
          if (m.room_id === viewing.value && m.from !== 'me') newHere = true
        }
        if (unknownRoom) await load() // you've been added to a room
        if (newHere && viewing.value !== null && document.visibilityState === 'visible') await markRead(viewing.value)
      } finally {
        polling = null
      }
    })()
    return polling
  }

  return { viewing, poll, receive, rooms, messagesByRoom, phasesByRoom, loadPhases, hasOlder, loadOlder, loading, loaded, error, unreadRoomCount, sortedRooms, roomById, load, loadMessages, markRead, send }
})
