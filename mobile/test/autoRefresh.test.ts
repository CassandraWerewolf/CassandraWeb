// The fallback refresh (composables/useAutoRefresh.ts): while the live stream is
// down the screen reloads every 15 seconds, and stops once the stream is back;
// coming back to the app with the stream down reconnects it at once and reloads.
import { PiniaColada, useQueryCache } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { useLiveStore } from 'cassy-shared/queries'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { DOWN_REFETCH_MS, useAutoRefresh } from '@/composables/useAutoRefresh'
import { useSessionStore } from '@/stores/session'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', async (input: string) => {
    const path = new URL(input, 'http://x').pathname
    if (path === '/api/me') return Response.json({ id: 7, name: 'Todd', level: 3, avatar: null, passwordBreached: false })
    if (path === '/api/chat/rooms') return Response.json([])
    throw new Error(`no fake for ${path}`)
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/**
 * Mounts a component that calls useAutoRefresh, logged in.
 * @returns the stores the test drives, and a spy on query reloads
 */
async function setUp() {
  const pinia = createPinia()
  let reloads: ReturnType<typeof vi.fn> | undefined
  let stores: { live: ReturnType<typeof useLiveStore>; session: ReturnType<typeof useSessionStore> } | undefined
  mount(
    defineComponent({
      setup() {
        const cache = useQueryCache()
        reloads = vi.spyOn(cache, 'invalidateQueries') as unknown as ReturnType<typeof vi.fn>
        stores = { live: useLiveStore(), session: useSessionStore() }
        useAutoRefresh()
        return () => null
      },
    }),
    { global: { plugins: [pinia, PiniaColada] } },
  )
  await stores!.session.ensure()
  await flushPromises()
  reloads!.mockClear()
  return { ...stores!, reloads: reloads! }
}

describe('the fallback refresh', () => {
  it('reloads every 15 seconds while the stream is down, and stops when it is back', async () => {
    const { live, reloads } = await setUp()
    vi.advanceTimersByTime(DOWN_REFETCH_MS * 2)
    expect(reloads).not.toHaveBeenCalled() // the stream is up: no timer at all

    live.up = false
    await flushPromises()
    vi.advanceTimersByTime(DOWN_REFETCH_MS)
    expect(reloads).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(DOWN_REFETCH_MS)
    expect(reloads).toHaveBeenCalledTimes(2)

    live.up = true // its hello arrived
    await flushPromises()
    vi.advanceTimersByTime(DOWN_REFETCH_MS * 3)
    expect(reloads).toHaveBeenCalledTimes(2)
  })

  it('coming back to the app with the stream down: reconnects now and reloads', async () => {
    const { live, reloads } = await setUp()
    const wake = vi.spyOn(live, 'wake')
    live.up = false
    await flushPromises()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(wake).toHaveBeenCalledTimes(1)
    expect(reloads).toHaveBeenCalledTimes(1)
  })
})
