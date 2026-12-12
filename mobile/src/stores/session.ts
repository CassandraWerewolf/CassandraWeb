import { defineStore } from 'pinia'
import { ref } from 'vue'
import * as api from '@/api'
import type { Me } from '@/api/types'

/** Who is logged in. */
export const useSessionStore = defineStore('session', () => {
  const me = ref<Me | null>(null)

  async function load() {
    me.value = await api.getMe()
  }

  return { me, load }
})
