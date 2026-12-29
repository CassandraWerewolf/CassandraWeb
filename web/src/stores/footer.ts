import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { FooterSectionId } from '@/lib/footerLinks'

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
 * page; the footer is on every page). Kept in this browser only: each device keeps its
 * own choices (Todd, 2026-12-29).
 */
export const useFooterStore = defineStore('footer', () => {
  const hidden = ref<FooterSectionId[]>(savedHidden())
  watch(hidden, () => localStorage.setItem(STORAGE_KEY, JSON.stringify({ hidden: hidden.value })), { deep: true })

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
