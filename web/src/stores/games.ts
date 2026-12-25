import { defineStore } from 'pinia'
import { ref } from 'vue'
import { loadFrontPage, type FrontPageData } from '@/lib/frontPage'

/**
 * The front page's games. For the mockup they come from the VM snapshot; in phase 5
 * from the API, through the shared client.
 */
export const useGamesStore = defineStore('games', () => {
  const data = ref<FrontPageData | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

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

  return { data, loading, error, load }
})
