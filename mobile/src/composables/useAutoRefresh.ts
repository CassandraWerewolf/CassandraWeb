// Reloads what's on screen at two moments, the same reload as pulling down:
//   - when the connection comes back (the browser's `online` event);
//   - when you come back to the app after more than a minute away.
// Only stores that have loaded once are reloaded (the rest load when their screen
// opens). The old data stays on screen until the new data arrives, so nothing
// flickers. No polling: nothing runs while you stay in the app or it's hidden.
// (vite-plugin-pwa and Workbox have nothing for this; these are browser events.)
import { onBeforeUnmount, onMounted } from 'vue'
import { useChatStore } from '@/stores/chat'
import { useGamesStore } from '@/stores/games'
import { useSessionStore } from '@/stores/session'
import { useSignupsStore } from '@/stores/signups'

const AWAY_MS = 60 * 1000

/**
 * Reloads the loaded stores when the connection returns or you come back after a minute away. Call once, in App.vue.
 */
export function useAutoRefresh() {
  const session = useSessionStore()
  const games = useGamesStore()
  const signups = useSignupsStore()
  const chat = useChatStore()

  function refresh() {
    if (session.status !== 'in') return
    if (games.loaded) games.load()
    if (signups.loaded) signups.load()
    if (chat.loaded) chat.load()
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
