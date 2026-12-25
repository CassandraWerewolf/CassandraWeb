// Live chat: asks the server what's new in all your rooms (chat.poll(), one
// request for every room), at a pace set by the screen you're on:
//   - a chat room: every second, as the full site's chat does for its room;
//   - the room list: every 5 seconds;
//   - anywhere else: every 30 seconds, so the tab bar's chat badge stays current.
// It stops while the app is hidden or offline, and asks straight away when you
// come back or the connection returns. Each ask waits for the last to finish.
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

const PACE_MS: Record<string, number> = { room: 1000, chat: 5000 }
const ELSEWHERE_MS = 30 * 1000

/** Polls for new chat at the current screen's pace while the app is visible and online. Call once, in App.vue. */
export function useChatPolling() {
  const route = useRoute()
  const chat = useChatStore()
  const session = useSessionStore()

  let timer: ReturnType<typeof setTimeout> | undefined
  const active = () => session.status === 'in' && document.visibilityState === 'visible' && navigator.onLine
  const pace = () => PACE_MS[String(route.name)] ?? ELSEWHERE_MS

  function schedule() {
    clearTimeout(timer)
    if (active()) timer = setTimeout(tick, pace())
  }
  async function tick() {
    clearTimeout(timer)
    if (!active()) return
    try {
      await chat.poll()
    } catch {
      // Offline or a server hiccup: try again at the usual pace.
    }
    schedule()
  }

  // A new screen sets a new pace (a chat room starts at once).
  watch(
    () => route.name,
    (name) => (name === 'room' ? tick() : schedule()),
  )
  watch(() => session.status, schedule)

  const onVisibility = () => (document.visibilityState === 'visible' ? tick() : clearTimeout(timer))
  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', tick)
    window.addEventListener('offline', schedule)
    schedule()
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', tick)
    window.removeEventListener('offline', schedule)
  })
}
