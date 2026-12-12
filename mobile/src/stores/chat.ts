import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as api from '@/api'
import type { ChatMessage, ChatRoom } from '@/api/types'
import { errorMessage } from '@/lib/errors'

/** Chat rooms and their messages. Shared by the app-bar badge, the room list and the room screen. */
export const useChatStore = defineStore('chat', () => {
  const rooms = ref<ChatRoom[]>([])
  const messagesByRoom = ref<Record<number, ChatMessage[]>>({})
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

  async function loadMessages(roomId: number) {
    messagesByRoom.value[roomId] = await api.getChatMessages(roomId)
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

  return { receive, rooms, messagesByRoom, loading, loaded, error, unreadRoomCount, sortedRooms, roomById, load, loadMessages, markRead, send }
})
