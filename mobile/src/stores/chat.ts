import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as api from '@/api'
import type { ChatMessage, ChatRoom } from '@/api/types'
import { errorMessage } from '@/lib/errors'
import { CHAT_PAGE_SIZE } from '@/api/constants'

/** When opening a room, load back at most this many messages to reach your last-read point. */
const OPEN_MAX_MESSAGES = 500

/** Chat rooms and their messages. Shared by the app-bar badge, the room list and the room screen. */
export const useChatStore = defineStore('chat', () => {
  const rooms = ref<ChatRoom[]>([])
  const messagesByRoom = ref<Record<number, ChatMessage[]>>({})
  /** Whether a room has older messages than those loaded (scroll up for more). */
  const hasOlder = ref<Record<number, boolean>>({})
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)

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

  async function load() {
    loading.value = true
    error.value = null
    try {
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
    ;(messagesByRoom.value[roomId] ??= []).push(message)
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

  return { receive, rooms, messagesByRoom, hasOlder, loadOlder, loading, loaded, error, unreadRoomCount, sortedRooms, roomById, load, loadMessages, markRead, send }
})
