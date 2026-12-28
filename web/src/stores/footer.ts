import type { FooterPrefs } from 'cassy-shared/api'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { FooterSectionId } from '@/lib/footerLinks'
import { usePrefsStore } from './prefs'

const STORAGE_KEY = 'cassandra.footer'

/** The footer sections this browser hid, or none. */
function savedHidden(): FooterSectionId[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { hidden?: FooterSectionId[] } | null
    return v?.hidden ?? []
  } catch {
    return []
  }
}

/**
 * Which optional footer sections the player hid (chosen under "Customize" on the front
 * page; the footer is on every page). Kept in this browser while logged out, and
 * with your account while logged in (stores/prefs.ts).
 */
export const useFooterStore = defineStore('footer', () => {
  const hidden = ref<FooterSectionId[]>(savedHidden())
  const changed = usePrefsStore().register<FooterPrefs>('footer', {
    toAccount: () => ({ hidden: [...hidden.value] }),
    fromAccount: (v) => {
      hidden.value = (v.hidden ?? []) as FooterSectionId[]
    },
    loadLocal: () => {
      hidden.value = savedHidden()
    },
    saveLocal: () => localStorage.setItem(STORAGE_KEY, JSON.stringify({ hidden: hidden.value })),
  })
  // flush 'sync': a change made while the account's choices are being shown isn't sent back.
  watch(hidden, changed, { deep: true, flush: 'sync' })

  function isShown(id: FooterSectionId) {
    return !hidden.value.includes(id)
  }

  function setShown(id: FooterSectionId, shown: boolean) {
    hidden.value = shown ? hidden.value.filter((h) => h !== id) : [...new Set([...hidden.value, id])]
  }

  function reset() {
    hidden.value = []
  }

  return { hidden, isShown, setShown, reset }
})
