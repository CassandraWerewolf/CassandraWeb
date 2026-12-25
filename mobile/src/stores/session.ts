import { useQuery, useQueryCache } from '@pinia/colada'
import type { LoginRequest, Me } from 'cassy-shared/api'
import { login as apiLogin, logout as apiLogout, onLoginEnded } from 'cassy-shared/client'
import { LOGIN_TAB_CHANNEL, meQuery } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

/** The app's login screen, as a full address (the app lives under /m/). */
export const LOGIN_URL = `${import.meta.env.BASE_URL}login`

/**
 * Who is logged in (GET /api/me, the shared `meQuery`). `status` is 'unknown'
 * until the server has been asked; the router waits for that before deciding
 * whether to show the login screen.
 */
export const useSessionStore = defineStore('session', () => {
  const queryCache = useQueryCache()
  const query = useQuery(meQuery)

  const me = computed<Me | null>(() => query.data.value ?? null)
  const status = computed<'unknown' | 'in' | 'out'>(() =>
    query.data.value === undefined ? 'unknown' : query.data.value ? 'in' : 'out',
  )
  /** Why you were sent to the login screen (your login ended, or you were blocked), for the login screen to show. */
  const notice = ref<string | null>(null)

  // One login for the app and the main site (one site, one cookie): a login or
  // logout in another tab, or in the site in the Full site tab's frame, comes here
  // at once, and ours goes to them. Logged out there: App.vue shows the login
  // screen, keeping the screen you were on as `next`.
  const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(LOGIN_TAB_CHANNEL)
  if (tabs) tabs.onmessage = () => void query.refetch()

  /** Asks the server once who you are. Safe to call from many places. */
  async function ensure(): Promise<void> {
    if (query.data.value !== undefined) return
    await query.refresh().catch(() => {})
  }

  /** Logs in. Throws ApiError with the server's message (wrong password, too many tries, blocked). */
  async function login(request: LoginRequest): Promise<void> {
    const user = await apiLogin(request)
    notice.value = null
    queryCache.setQueryData(meQuery.key, user)
    tabs?.postMessage('login')
  }

  /**
   * Logs out, then reloads the app at the login screen, so nothing of the last
   * player stays in memory (games, chat, orders). Matters on a shared phone.
   */
  async function logout(): Promise<void> {
    await apiLogout()
    tabs?.postMessage('logout')
    window.location.replace(LOGIN_URL)
  }

  // The API said your login ended (it expired, you logged out elsewhere, or you
  // were blocked): App.vue sends you to the login screen.
  onLoginEnded((ended) => {
    const wasIn = me.value !== null
    queryCache.setQueryData(meQuery.key, null)
    if (ended.reason === 'blocked') notice.value = ended.message
    else if (wasIn) notice.value = 'Your login has ended. Please log in again.'
  })

  return { me, status, notice, ensure, login, logout }
})
