// A tapped notification while the app is open: the push worker's message names a
// path, and the app opens it (src/lib/pushOpen.ts). Only the app's own /m/ paths.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { appRoute, listenForPushOpen } from '@/lib/pushOpen'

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
    listenForPushOpen(router)
    expect(container.startMessages).toHaveBeenCalled()

    container.dispatchEvent(new MessageEvent('message', { data: { type: 'something-else', path: '/m/chat/9' } }))
    container.dispatchEvent(new MessageEvent('message', { data: { type: 'cassy-push-open', path: '/game/1' } }))
    await router.isReady()
    expect(router.currentRoute.value.fullPath).toBe('/')

    container.dispatchEvent(new MessageEvent('message', { data: { type: 'cassy-push-open', path: `${import.meta.env.BASE_URL}chat/7` } }))
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/chat/7'))
  })
})
