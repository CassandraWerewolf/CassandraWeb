import { useQueryCache } from '@pinia/colada'
import type { LiveEventData, LiveEventName } from 'cassy-shared/api'
import { openLive, type LiveHandlers, type LiveStream } from 'cassy-shared/client'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { ME_QUERY, useUserStore } from './user'

/**
 * Query keys for a game's data start with ['game', gameId] (a convention for
 * every page from phase 5 on): a note that the game changed refreshes them all.
 */
export const gameKey = (gameId: number) => ['game', gameId] as const

/**
 * The live stream, one per tab (GET /api/live). Opens once we know who you
 * are, and again whenever that changes (log in, log out, in this or another
 * tab), so it always carries what the user now on screen may see.
 *
 * What it does with each event:
 * - game, orders: that game's queries refresh (only those on screen refetch);
 * - reset: everything but `me` refreshes (you were away too long);
 * - login: `me` reloads, which reopens the stream if you changed;
 * - chat, read, typing: the chat screens (phase 7) subscribe with `on`.
 */
export const useLiveStore = defineStore('live', () => {
  const user = useUserStore()
  const queryCache = useQueryCache()

  /** The chat room open on the page (only it gets typing). */
  const room = ref<number | null>(null)
  /** The stream has said hello at least once. */
  const connected = ref(false)

  let stream: LiveStream | null = null
  const listeners = new Map<LiveEventName, Set<(data: never) => void>>()

  /** Listens to one kind of event (for the chat screens); returns the way to stop. */
  function on<K extends LiveEventName>(name: K, handler: (data: LiveEventData<K>) => void): () => void {
    let set = listeners.get(name)
    if (!set) listeners.set(name, (set = new Set()))
    set.add(handler)
    return () => void set.delete(handler)
  }

  function emit<K extends LiveEventName>(name: K, data: LiveEventData<K>) {
    for (const handler of listeners.get(name) ?? []) (handler as (d: LiveEventData<K>) => void)(data)
  }

  const handlers: LiveHandlers = {
    hello: (data) => {
      connected.value = true
      emit('hello', data)
    },
    game: (data) => {
      if (data.gameId !== null) void queryCache.invalidateQueries({ key: gameKey(data.gameId) })
      emit('game', data)
    },
    orders: (data) => {
      if (data.gameId !== null) void queryCache.invalidateQueries({ key: gameKey(data.gameId) })
      emit('orders', data)
    },
    rooms: (data) => {
      if (data.gameId !== null) void queryCache.invalidateQueries({ key: gameKey(data.gameId) })
      emit('rooms', data)
    },
    reset: (data) => {
      void queryCache.invalidateQueries({ predicate: (entry) => entry.key[0] !== 'me' })
      emit('reset', data)
    },
    login: (data) => {
      void queryCache.invalidateQueries({ key: ME_QUERY.key })
      emit('login', data)
    },
    chat: (data) => emit('chat', data),
    read: (data) => emit('read', data),
    typing: (data) => emit('typing', data),
  }

  function open() {
    stream?.close()
    stream = openLive(handlers, { room: room.value })
  }

  /** Starts the stream once we know who you are; App.vue calls it once. */
  async function start(): Promise<void> {
    if (stream || typeof EventSource === 'undefined') return
    await user.ready()
    open()
    // Someone else is on screen now: a stream made for the old user mustn't stay.
    watch(
      () => [user.id, user.level],
      () => open(),
    )
  }

  /** Opens another chat room (or none): the stream reconnects with it. */
  function setRoom(next: number | null) {
    room.value = next
    stream?.setRoom(next)
  }

  /** You're typing in the open room: call on each keystroke; sent at most every 2 s. */
  function typing(): void {
    void stream?.typing().catch(() => {})
  }

  function stop() {
    stream?.close()
    stream = null
  }

  return { room, connected, start, stop, setRoom, typing, on }
})
