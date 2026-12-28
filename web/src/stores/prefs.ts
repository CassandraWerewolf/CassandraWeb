import { useQuery, useQueryCache } from '@pinia/colada'
import type { Prefs, PrefsSection } from 'cassy-shared/api'
import { savePrefs } from 'cassy-shared/client'
import { prefsQuery } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useUserStore } from './user'

/** How long after the last change your choices are sent to your account. */
export const SAVE_DELAY_MS = 1000

/** What a store that keeps choices gives the prefs store (one per section). */
export interface PrefsSectionSync<T> {
  /** The section's choices as your account keeps them (no column widths). */
  toAccount: () => T
  /** Show your account's choices. */
  fromAccount: (value: T) => void
  /** Show this browser's own choices again (after logging out). */
  loadLocal: () => void
  /** Keep the current choices in this browser (while logged out). */
  saveLocal: () => void
}

type AnySync = PrefsSectionSync<unknown>

/**
 * Your choices (table columns and sort, front-page panels and filters, the player
 * page's layout, footer sections) follow you between browsers when you're logged in.
 *
 * - Logged out: each store keeps its choices in this browser (localStorage).
 * - Logging in: if your account has saved choices, they replace what's on screen;
 *   if it has none, this browser's choices are saved to it.
 * - Logged in: changes go to your account (the whole document, a second after the
 *   last change; the last save wins), not to this browser; another browser sees
 *   them when you go back to it (prefsQuery refreshes on focus).
 * - Logging out: this browser's own choices come back.
 *
 * Column widths always stay in the browser (the tables store keeps them itself).
 */
export const usePrefsStore = defineStore('prefs', () => {
  const user = useUserStore()
  const queryCache = useQueryCache()
  const query = useQuery(() => ({ ...prefsQuery, enabled: user.loggedIn }))

  const sections = new Map<PrefsSection, AnySync>()
  /** local: logged out; waiting: logged in, account not read yet; account: in step with the account. */
  const mode = ref<'local' | 'waiting' | 'account'>(user.loggedIn ? 'waiting' : 'local')
  /** The account's document as last read or saved (sections no store has registered yet stay as they were). */
  let accountPrefs: Prefs = { version: 1 }
  /** The updatedAt of the account's document we last read or saved. */
  let accountUpdatedAt: string | null = null
  let applying = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const saveError = ref<string | null>(null)

  function applyAccount(prefs: Prefs) {
    accountPrefs = prefs
    applying = true
    try {
      for (const [name, sync] of sections) {
        const value = prefs[name]
        if (value !== undefined) sync.fromAccount(value)
      }
    } finally {
      applying = false
    }
  }

  function document(): Prefs {
    const doc: Prefs = { ...accountPrefs, version: 1 }
    for (const [name, sync] of sections) (doc as Record<string, unknown>)[name] = sync.toAccount()
    return doc
  }

  async function saveNow(): Promise<void> {
    timer = null
    if (mode.value !== 'account' || !user.loggedIn) return
    const doc = document()
    try {
      const saved = await savePrefs(doc)
      accountPrefs = doc
      accountUpdatedAt = saved.updatedAt
      saveError.value = null
      queryCache.setQueryData(prefsQuery.key, { prefs: doc, updatedAt: saved.updatedAt })
    } catch (err) {
      saveError.value = err instanceof Error ? err.message : String(err)
    }
  }

  function scheduleSave() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void saveNow(), SAVE_DELAY_MS)
  }

  // The account's document arrived (after logging in, or on coming back to the tab).
  watch(
    () => query.data.value,
    (answer) => {
      if (!answer || !user.loggedIn) return
      if (mode.value === 'waiting') {
        mode.value = 'account'
        if (answer.prefs) {
          accountUpdatedAt = answer.updatedAt
          applyAccount(answer.prefs)
        } else {
          // A first login: this browser's choices become the account's.
          void saveNow()
        }
        return
      }
      // Another browser saved since: show its choices, unless ours are about to be sent.
      if (answer.prefs && answer.updatedAt !== accountUpdatedAt && !timer) {
        accountUpdatedAt = answer.updatedAt
        applyAccount(answer.prefs)
      }
    },
    { immediate: true },
  )

  // Logging in or out, or someone else logging in in this tab.
  watch(
    () => user.id,
    (id, before) => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      accountPrefs = { version: 1 }
      accountUpdatedAt = null
      if (id === null) {
        mode.value = 'local'
        applying = true
        try {
          for (const sync of sections.values()) sync.loadLocal()
        } finally {
          applying = false
        }
      } else if (id !== before) {
        mode.value = 'waiting'
      }
    },
  )

  /**
   * A store's choices join in. If the account's are already here, they're shown at once.
   * Returns what the store calls when its choices change.
   */
  function register<T>(name: PrefsSection, sync: PrefsSectionSync<T>): () => void {
    sections.set(name, sync as AnySync)
    const value = accountPrefs[name]
    if (mode.value === 'account' && value !== undefined) {
      applying = true
      try {
        sync.fromAccount(value as T)
      } finally {
        applying = false
      }
    }
    return () => changed(name)
  }

  function changed(name: PrefsSection) {
    if (applying) return
    if (mode.value === 'local') sections.get(name)?.saveLocal()
    else if (mode.value === 'account') scheduleSave()
    // waiting: the account's choices are about to replace these anyway.
  }

  /** Sends a waiting save at once (tests, and before the page closes). */
  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer)
      await saveNow()
    }
  }

  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => void flush())

  return { mode: computed(() => mode.value), saveError, register, flush }
})
