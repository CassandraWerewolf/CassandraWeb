import { useQueryCache } from '@pinia/colada'
import type { LiveEventData, LiveEventName } from 'cassy-shared/api'
import { openLive, type LiveHandlers, type LiveStream } from 'cassy-shared/client'
import { keys, refreshesFor, type Refresh } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useUserStore } from './user'

/**
 * Query keys for a game's data start with ['game', gameId] (cassy-shared/queries
 * keys.ts): a note that the game changed refreshes them all.
 */
export const gameKey = (gameId: number) => keys.game(gameId)

/**
 * The live stream, one per tab (GET /api/live). Opens once we know who you
 * are, and again whenever that changes (log in, log out, in this or another
 * tab), so it always carries what the user now on screen may see.
 *
 * What each event refreshes is one table for both apps (cassy-shared/queries
 * live.ts): a game's change refreshes that game's queries and the lists; reset,
 * everything but `me`; login, `me` (which reopens the stream if you changed).
 * Only queries on screen fetch again. Chat lines, read pointers and typing go to
 * the chat screens (phase 7), which subscribe with `on`.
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

  function refresh(list: Refresh[]) {
    for (const r of list) {
      if ('key' in r) void queryCache.invalidateQueries({ key: r.key })
      else void queryCache.invalidateQueries({ predicate: (entry) => !r.allBut.includes(entry.key[0] as never) })
    }
  }

  function handle<K extends LiveEventName>(name: K) {
    return (data: LiveEventData<K>) => {
      if (name === 'hello') connected.value = true
      refresh(refreshesFor(name, data))
      emit(name, data)
    }
  }

  const handlers: LiveHandlers = {
    hello: handle('hello'),
    game: handle('game'),
    orders: handle('orders'),
    rooms: handle('rooms'),
    reset: handle('reset'),
    login: handle('login'),
    chat: handle('chat'),
    read: handle('read'),
    typing: handle('typing'),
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
