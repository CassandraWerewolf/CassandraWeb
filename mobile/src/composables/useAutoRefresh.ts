// Keeps what's on screen current when the live stream can't (Todd: a timer only
// as the fallback). The stream normally brings every change as it happens; this
// reloads the screen's data:
//   - every DOWN_REFETCH_MS while the stream is down (an error until its next
//     hello), and not while the phone is offline: the queries on screen and the
//     open room's newest messages. It stops at the stream's next hello, which
//     resumes from its last event;
//   - when the connection comes back (the browser's `online` event);
//   - when you come back to the app: at once if the stream isn't connected (it
//     reconnects now too), or after more than a minute away (an iPhone suspends a
//     Home Screen app, and its stream with it).
// Only queries on screen fetch again; the old data stays until the new arrives,
// so nothing flickers.
import { useQueryCache } from '@pinia/colada'
import { useLiveStore } from 'cassy-shared/queries'
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

/** Back after longer than this away, the screen reloads even with the stream connected. */
const AWAY_MS = 60 * 1000
/** While the stream is down, the screen reloads this often. */
export const DOWN_REFETCH_MS = 15 * 1000

/** Reloads the screen's data while the stream is down, when the connection returns, and on coming back. Call once, in App.vue. */
export function useAutoRefresh(): void {
  const session = useSessionStore()
  const chat = useChatStore()
  const live = useLiveStore()
  const queryCache = useQueryCache()

  function refresh() {
    if (session.status !== 'in') return
    void queryCache.invalidateQueries()
    if (chat.viewing !== null) void chat.catchUp(chat.viewing)
  }

  let downTimer: ReturnType<typeof setInterval> | undefined
  const stopTimer = watch(
    () => session.status === 'in' && !live.up,
    (down) => {
      clearInterval(downTimer)
      downTimer = down
        ? setInterval(() => {
            if (navigator.onLine) refresh()
          }, DOWN_REFETCH_MS)
        : undefined
    },
    { immediate: true },
  )

  let hiddenAt: number | null = null
  function onVisibility() {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (!navigator.onLine) return
    if (!live.up) {
      live.wake()
      refresh()
    } else if (away > AWAY_MS) refresh()
  }

  onMounted(() => {
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    stopTimer()
    clearInterval(downTimer)
    window.removeEventListener('online', refresh)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
