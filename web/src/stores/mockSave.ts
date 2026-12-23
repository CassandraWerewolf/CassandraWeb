import { defineStore } from 'pinia'
import { ref } from 'vue'

/** A request the real site would send (phase 5 API): every action is a non-GET with a JSON body. */
export interface MockRequest {
  method: 'POST' | 'PUT' | 'DELETE'
  path: string
  body?: unknown
}

/**
 * Mockup only: an editor's Save changes the page (until the next reload) and tells you
 * the request the real site would send, in one snackbar (MockSaveSnackbar in App.vue).
 * Nothing is sent.
 */
export const useMockSaveStore = defineStore('mockSave', () => {
  const open = ref(false)
  const request = ref<MockRequest | null>(null)

  function saved(r: MockRequest) {
    request.value = r
    open.value = false
    // Re-open on the next tick so a second save shows its own message.
    queueMicrotask(() => (open.value = true))
  }

  return { open, request, saved }
})
