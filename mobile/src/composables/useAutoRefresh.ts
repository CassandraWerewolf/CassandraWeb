// Reloads what's on screen at two moments, the same reload as pulling down:
//   - when the connection comes back (the browser's `online` event);
//   - when you come back to the app after more than a minute away (an iPhone
//     suspends a Home Screen app, and its live stream with it).
// Only queries on screen fetch again; the old data stays until the new arrives,
// so nothing flickers. No polling: nothing runs while you stay in the app.
// (Phase 8.4 adds the timed refetch while the live stream is down.)
import { useQueryCache } from '@pinia/colada'
import { onBeforeUnmount, onMounted } from 'vue'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

const AWAY_MS = 60 * 1000

/** Reloads the screen's data when the connection returns or you come back after a minute away. Call once, in App.vue. */
export function useAutoRefresh(): void {
  const session = useSessionStore()
  const chat = useChatStore()
  const queryCache = useQueryCache()

  function refresh() {
    if (session.status !== 'in') return
    void queryCache.invalidateQueries()
    if (chat.viewing !== null) void chat.catchUp(chat.viewing)
  }

  let hiddenAt: number | null = null
  function onVisibility() {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (away > AWAY_MS && navigator.onLine) refresh()
  }

  onMounted(() => {
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', refresh)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
