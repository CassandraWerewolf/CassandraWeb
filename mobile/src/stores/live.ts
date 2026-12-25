import { useQueryCache } from '@pinia/colada'
import type { LiveEventData, LiveEventName } from 'cassy-shared/api'
import { openLive, type LiveHandlers, type LiveStream } from 'cassy-shared/client'
import { keys, refreshesFor, type Refresh } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useChatStore } from './chat'
import { useSessionStore } from './session'

/**
 * The live stream (GET /api/live), one for the app: it opens once you're logged
 * in, carries the chat room on screen (for typing), and turns each event into
 * fresh data, so nothing on screen needs a timer:
 *   - game, orders and rooms events refresh that game's queries and the lists
 *     (the shared table, cassy-shared/queries live.ts), so the game cards, the
 *     order sheet and the room list follow;
 *   - chat lines, read pointers and typing go to the chat store;
 *   - reset reloads everything; login reloads who you are, and if someone
 *     else is now logged in, the app reloads so nothing of the last player stays.
 *
 * `up` says whether the stream is connected (the header's "reconnecting" mark).
 * Phase 8.2 moves this into cassy-shared, for the desktop too.
 */
export const useLiveStore = defineStore('live', () => {
  const session = useSessionStore()
  const chat = useChatStore()
  const queryCache = useQueryCache()

  /** The stream is connected (its hello arrived, no error since). */
  const up = ref(true)
  /** The chat room on screen. */
  const room = ref<number | null>(null)
  let stream: LiveStream | null = null

  function refresh(list: Refresh[]) {
    for (const r of list) {
      if ('key' in r) void queryCache.invalidateQueries({ key: r.key })
      else void queryCache.invalidateQueries({ predicate: (entry) => !r.allBut.includes(entry.key[0] as never) })
    }
  }

  function handle<K extends LiveEventName>(name: K, then?: (data: LiveEventData<K>) => void) {
    return (data: LiveEventData<K>) => {
      refresh(refreshesFor(name, data))
      then?.(data)
    }
  }

  const handlers: LiveHandlers = {
    game: handle('game'),
    orders: handle('orders'),
    rooms: handle('rooms', (d) => {
      if (d.roomId !== null) void queryCache.invalidateQueries({ key: keys.chat(d.roomId) })
    }),
    reset: handle('reset', () => {
      if (chat.viewing !== null) void chat.loadMessages(chat.viewing)
    }),
    login: handle('login'),
    chat: (d) => chat.receive(d),
    read: (d) => {
      // Your read pointer moved on another device: the counts are the server's to work out.
      if (d.roomId !== chat.viewing) void chat.load()
    },
    typing: (d) => chat.typed(d),
  }

  function open() {
    stream?.close()
    stream = openLive(handlers, { room: room.value, onStatus: (ok) => (up.value = ok) })
  }

  /** Starts the stream once you're logged in, and follows logins and logouts; App.vue calls it once. */
  function start(): void {
    if (typeof EventSource === 'undefined') return
    watch(
      () => session.me?.id ?? null,
      (id, before) => {
        // Someone else is logged in now (on another tab or device): start afresh.
        if (before && id !== before) {
          window.location.reload()
          return
        }
        if (id === null) {
          stream?.close()
          stream = null
          up.value = true
        } else if (!stream) {
          open()
        }
      },
      { immediate: true },
    )
  }

  /** The chat room on screen (or none): the stream reconnects with it, resuming where it was. */
  function setRoom(next: number | null) {
    room.value = next
    stream?.setRoom(next)
  }

  /** You're typing in the room on screen: call on each keystroke; sent at most every 2 s. */
  function typing(): void {
    void stream?.typing().catch(() => {})
  }

  return { up, room, start, setRoom, typing }
})
