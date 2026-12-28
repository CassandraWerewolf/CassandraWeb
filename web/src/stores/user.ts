import { useQuery, useQueryCache } from '@pinia/colada'
import { Me, type LoginRequest } from 'cassy-shared/api'
import { ApiError, forgetPushDevice, login as apiLogin, logout as apiLogout, onLoginEnded } from 'cassy-shared/client'
import { LOGIN_TAB_CHANNEL, meQuery } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'
import { browserPush, rememberDevice, thisDevice } from '@/lib/push'

/** Who is logged in (GET /api/me): the shared query (cassy-shared/queries). */
export const ME_QUERY = meQuery

/** Tells this site's other open tabs (and the mobile app) that you logged in or out, so they reload too. */
export const TAB_CHANNEL = LOGIN_TAB_CHANNEL

/**
 * The development-only preview (?level=3 shows the site as a player sees it, for
 * comparing pages): it can only lower the level shown, never raise it, and it
 * changes only what this app shows; the server still checks your real level.
 * Production builds ignore it.
 */
function previewLevel(): 1 | 2 | 3 | null {
  if (!import.meta.env.DEV) return null
  const asked = Number(new URLSearchParams(location.search).get('level'))
  return asked === 1 || asked === 2 || asked === 3 ? asked : null
}

/**
 * The login the server wrote into the page (server/src/web/page.ts), read once at start-up,
 * so the first page doesn't wait for GET /api/me. The tag is removed once read.
 *
 * @returns you, null when logged out, or undefined when the page holds none (the Vite dev
 *   server, a blocked user, or a server that couldn't read it): the app then asks /api/me
 */
export function pageLogin(): Me | null | undefined {
  const tag = document.getElementById('cassy-me')
  if (!tag) return undefined
  tag.remove()
  try {
    const read = Me.nullable().safeParse(JSON.parse(tag.textContent ?? ''))
    return read.success ? read.data : undefined
  } catch {
    return undefined
  }
}

/**
 * Who is logged in, and logging in and out: the one login for the whole site.
 * After a login or logout every query on screen reloads, so the page you're on
 * shows what you may now see.
 */
export const useUserStore = defineStore('user', () => {
  const queryCache = useQueryCache()
  // The page's own login fills `me` before its query starts, so it isn't asked for again (it still refreshes as below).
  const fromPage = pageLogin()
  if (fromPage !== undefined) queryCache.setQueryData(ME_QUERY.key, fromPage)
  const meQuery = useQuery(ME_QUERY)
  const me = computed<Me | null>(() => meQuery.data.value ?? null)
  const preview = previewLevel()

  const id = computed(() => me.value?.id ?? null)
  const name = computed(() => me.value?.name ?? '')
  /** Your BGG avatar's link, or null. */
  const avatar = computed(() => me.value?.avatar ?? null)
  /** Your last login found your password in a data breach or on the common list: the site asks you to change it. */
  const passwordBreached = computed(() => me.value?.passwordBreached === true)
  /** 1 Admin, 2 Staff, 3 Player (as in werewolf/php/permissions.php); 0 when logged out. */
  const level = computed(() => (me.value ? Math.max(me.value.level, preview ?? 0) : 0))
  /** Logged in (levels 1-3; a blocked user is never logged in). */
  const loggedIn = computed(() => level.value >= 1)
  /** Level 1-2 admins (permissions.php). */
  const isAdmin = computed(() => level.value === 1 || level.value === 2)

  /** The login dialog (components/LoginDialog.vue). */
  const loginOpen = ref(false)
  /** A message for the bottom of the page (you were blocked, your login ended, logging out failed). */
  const notice = ref<string | null>(null)

  /**
   * Waits until we know who you are: the page check (router.ts) runs this
   * before every page. Only the first page waits, and only when the page
   * didn't carry the login (pageLogin); after that `me` refreshes by itself
   * (coming back to the tab, or once it's 5 minutes old).
   */
  async function ready(): Promise<void> {
    if (meQuery.data.value !== undefined) return
    await meQuery.refresh().catch(() => {})
  }

  /**
   * Reloads every query but `me` (already set): the page's data, as the new
   * user. Waits for the screen to update first, so a page that has just become
   * "Login Required" isn't asked for its data again.
   */
  async function reloadPageData(): Promise<void> {
    await nextTick()
    await queryCache.invalidateQueries({ predicate: (entry) => entry.key[0] !== 'me' })
  }

  function setMe(user: Me | null) {
    queryCache.setQueryData(ME_QUERY.key, user)
  }

  const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(TAB_CHANNEL)
  if (tabs) {
    tabs.onmessage = () => {
      // Another tab logged in or out: everything here, `me` included, is out of date.
      void queryCache.invalidateQueries()
    }
  }

  function openLogin() {
    loginOpen.value = true
  }

  // However the login arrives (this dialog, another tab, or coming back to a tab
  // after logging in elsewhere), the dialog has nothing left to do: close it, so
  // it never sits over the page it was opened for.
  watch(loggedIn, (now) => {
    if (now) loginOpen.value = false
  })

  /** Logs in. Throws ApiError with the server's message (wrong password, too many logins, blocked). */
  async function login(request: LoginRequest): Promise<void> {
    const user = await apiLogin(request)
    setMe(user)
    loginOpen.value = false
    tabs?.postMessage('login')
    await reloadPageData()
  }

  async function logout(): Promise<void> {
    // Notifications on this device stop first: the next person here shouldn't get yours.
    const me = id.value
    if (thisDevice(me) !== null && me !== null) {
      try {
        const endpoint = await browserPush.unsubscribe()
        if (endpoint) await forgetPushDevice(endpoint)
      } catch {
        // The browser or server refused; logging out still goes ahead.
      }
      rememberDevice(me, null)
    }
    try {
      await apiLogout()
    } catch (err) {
      notice.value = err instanceof ApiError ? err.message : String(err)
      return
    }
    setMe(null)
    tabs?.postMessage('logout')
    await reloadPageData()
  }

  // The API said your login ended (it expired, you logged out in another
  // browser, or you were blocked): show the site as logged out.
  onLoginEnded((ended) => {
    const wasLoggedIn = me.value !== null
    setMe(null)
    if (ended.reason === 'blocked') notice.value = ended.message
    else if (wasLoggedIn) notice.value = 'Your login has ended. Please log in again.'
    void reloadPageData()
  })

  return { id, name, avatar, passwordBreached, level, loggedIn, isAdmin, loginOpen, notice, ready, openLogin, login, logout }
})
