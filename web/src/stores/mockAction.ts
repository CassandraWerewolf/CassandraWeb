import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Mockup only: what an action link or edit button would do. Every action shows it in
 * one dialog (MockActionDialog in App.vue) and changes nothing.
 */
export const useMockActionStore = defineStore('mockAction', () => {
  const open = ref(false)
  const what = ref('')

  function show(description: string) {
    what.value = description
    open.value = true
  }

  return { open, what, show }
})
