import { defineStore } from 'pinia'
import { ref } from 'vue'
import * as api from '@/api'
import type { Signup } from '@/api/types'
import { errorMessage } from '@/lib/errors'

/** Games open for sign-up. */
export const useSignupsStore = defineStore('signups', () => {
  const list = ref<Signup[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)

  async function load() {
    loading.value = true
    error.value = null
    try {
      list.value = await api.getSignups()
      loaded.value = true
    } catch (e) {
      error.value = errorMessage(e)
    } finally {
      loading.value = false
    }
  }

  return { list, loading, loaded, error, load }
})
