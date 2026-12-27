// A tapped notification: the push worker's message, or the note it leaves in Cache
// Storage, names a path, and the app opens it (src/lib/pushOpen.ts). Only the app's own
// /m/ paths.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { appRoute, listenForPushOpen, PUSH_NOTE_MAX_AGE_MS, takePushNote } from '@/lib/pushOpen'

describe('appRoute', () => {
  it("turns the sender's app paths into the router's", () => {
    expect(appRoute('/m/chat/5', '/m/')).toBe('/chat/5')
    expect(appRoute('/m/chat/5?thread=40', '/m/')).toBe('/chat/5?thread=40')
    expect(appRoute('/m/', '/m/')).toBe('/')
  })

  it("leaves the site's paths and anything odd alone", () => {
    expect(appRoute('/game/123/chat/5', '/m/')).toBeNull()
    expect(appRoute('/', '/m/')).toBeNull()
    expect(appRoute(42, '/m/')).toBeNull()
    expect(appRoute(undefined, '/m/')).toBeNull()
  })
})

describe('listenForPushOpen', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("opens the message's place, and starts the worker's messages", async () => {
    const container = Object.assign(new EventTarget(), { startMessages: vi.fn() })
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { serviceWorker: container }))
    const Blank = defineComponent({ render: () => null })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: Blank },
        { path: '/chat/:roomId', component: Blank },
      ],
    })
    await router.push('/')
    const stop = listenForPushOpen(router)
    expect(container.startMessages).toHaveBeenCalled()

    container.dispatchEvent(new MessageEvent('message', { data: { type: 'something-else', path: '/m/chat/9' } }))
    container.dispatchEvent(new MessageEvent('message', { data: { type: 'cassy-push-open', path: '/game/1' } }))
    await router.isReady()
    expect(router.currentRoute.value.fullPath).toBe('/')

    container.dispatchEvent(new MessageEvent('message', { data: { type: 'cassy-push-open', path: `${import.meta.env.BASE_URL}chat/7` } }))
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/chat/7'))
    stop()
  })
})

/**
 * A stand-in for Cache Storage holding at most a note the push worker left.
 * @param note - the note's contents, or undefined for none
 * @returns the fake and the notes it holds
 */
function fakeCaches(note?: object) {
  const notes = new Map<string, string>()
  if (note) notes.set('/pending', JSON.stringify(note))
  const cache = {
    match: async (key: string) => (notes.has(key) ? new Response(notes.get(key)) : undefined),
    delete: async (key: string) => notes.delete(key),
    put: async (key: string, value: Response) => void notes.set(key, await value.text()),
  }
  vi.stubGlobal('caches', { open: async () => cache })
  return notes
}

describe('takePushNote', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gives the path once, then nothing', async () => {
    const notes = fakeCaches({ path: '/m/chat/7', at: 1_000 })
    expect(await takePushNote(2_000)).toBe('/m/chat/7')
    expect(notes.size).toBe(0)
    expect(await takePushNote(2_000)).toBeNull()
  })

  it('deletes a stale or odd note without giving it', async () => {
    let notes = fakeCaches({ path: '/m/chat/7', at: 1_000 })
    expect(await takePushNote(1_000 + PUSH_NOTE_MAX_AGE_MS + 1)).toBeNull()
    expect(notes.size).toBe(0)
    notes = fakeCaches({ path: 42, at: 1_000 })
    expect(await takePushNote(1_000)).toBeNull()
    expect(notes.size).toBe(0)
  })
})

describe('listenForPushOpen and the note', () => {
  let stop = () => {}
  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
  })

  /**
   * A router on / with a chat route, and the worker's message channel.
   * @returns the router
   */
  async function setUp() {
    const container = Object.assign(new EventTarget(), { startMessages: vi.fn() })
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { serviceWorker: container }))
    const Blank = defineComponent({ render: () => null })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: Blank },
        { path: '/chat/:roomId', component: Blank },
      ],
    })
    await router.push('/')
    return router
  }

  it("opens the note's place when the app starts (no message came)", async () => {
    fakeCaches({ path: `${import.meta.env.BASE_URL}chat/8`, at: Date.now() })
    const router = await setUp()
    stop = listenForPushOpen(router)
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/chat/8'))
  })

  it('finds a note the worker leaves just after the app came to the front (the iPhone order)', async () => {
    const notes = fakeCaches()
    const router = await setUp()
    stop = listenForPushOpen(router)
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 300))
    notes.set('/pending', JSON.stringify({ path: `${import.meta.env.BASE_URL}chat/10`, at: Date.now() }))
    expect(router.currentRoute.value.fullPath).toBe('/')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/chat/10'), { timeout: 2000 })
  })

  it("opens the note's place when the app comes to the front", async () => {
    const notes = fakeCaches()
    const router = await setUp()
    stop = listenForPushOpen(router)
    notes.set('/pending', JSON.stringify({ path: `${import.meta.env.BASE_URL}chat/9`, at: Date.now() }))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/chat/9'))
    expect(notes.size).toBe(0)
  })
})
