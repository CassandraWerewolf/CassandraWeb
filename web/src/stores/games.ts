import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { loadFrontPage, type FrontPageData } from '@/lib/frontPage'

/**
 * The front page's games. For the mockup they come from the VM snapshot; in phase 5
 * from the API, through the shared client.
 */
export const useGamesStore = defineStore('games', () => {
  const data = ref<FrontPageData | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  /** Every moderator named on the front page, for the menu's player search (mockup only). */
  const playerNames = computed(() => {
    const d = data.value
    if (!d) return []
    const lists = [d.signup_fast, d.signup_standard_date, d.signup_standard_swf]
    return [...new Set(lists.flat().flatMap((g) => g.mods).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  })

  async function load() {
    loading.value = true
    error.value = null
    try {
      data.value = await loadFrontPage()
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    } finally {
      loading.value = false
    }
  }

  return { data, loading, error, playerNames, load }
})
