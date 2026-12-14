import { defineStore } from 'pinia'
import { ref } from 'vue'
import * as api from '@/api'
import { isLoggedOut } from '@/api/errors'
import type { LoginRequest, Me } from '@/api/types'

/**
 * Who is logged in. `status` starts as 'unknown' until the server has been asked;
 * the router waits for that before deciding whether to show the login screen.
 */
export const useSessionStore = defineStore('session', () => {
  const me = ref<Me | null>(null)
  const status = ref<'unknown' | 'in' | 'out'>('unknown')
  let checking: Promise<void> | null = null

  // Any call that finds you logged out (say your login expired) lands here.
  api.setLoggedOutHandler(() => {
    me.value = null
    status.value = 'out'
  })

  /** Ask the server once who you are. Safe to call from many places. */
  function ensure(): Promise<void> {
    if (status.value !== 'unknown') return Promise.resolve()
    checking ??= load().finally(() => (checking = null))
    return checking
  }

  async function load() {
    try {
      me.value = await api.getMe()
      status.value = 'in'
    } catch (e) {
      if (!isLoggedOut(e)) throw e
    }
  }

  async function login(request: LoginRequest) {
    me.value = await api.login(request)
    status.value = 'in'
  }

  /**
   * Log out, then reload the app so nothing from the last player stays in memory
   * (games, chat, orders). Matters on a shared phone.
   */
  async function logout() {
    await api.logout()
    window.location.replace(`${window.location.pathname}#/login`)
    window.location.reload()
  }

  return { me, status, ensure, load, login, logout }
})
