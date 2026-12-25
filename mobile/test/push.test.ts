// The notification store (stores/push.ts) with a fake browser and a fake API:
// turning this phone on adds it to your devices, turning it off forgets it at
// the server before the browser drops it, and muting a game updates the list.
import { createPinia, setActivePinia } from 'pinia'
import { PiniaColada } from '@pinia/colada'
import { createApp } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PushDevice, PushSettings } from 'cassy-shared/api'
import { usePushBrowser, type PushSubscriptionJson } from '@/lib/webPush'
import { usePushStore } from '@/stores/push'

const SUB: PushSubscriptionJson = { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } }
const ALL_ON = { messages: true, mentionsThreads: true, dusk: true, dawn: true }

/** Every API call, in order: "METHOD path". */
let calls: string[] = []
let subscribed: PushSubscriptionJson | null = null
let settings: PushSettings = { kinds: ALL_ON, updatedAt: null, mutedGames: [] }

/**
 * The fake API's answers.
 * @param method - the HTTP method
 * @param path - the path after /api/
 */
function answer(method: string, path: string): unknown {
  if (path === 'me') return { id: 7, name: 'Todd', level: 3, avatar: null, passwordBreached: false }
  if (path === 'push/key') return { publicKey: 'BKey' }
  if (method === 'POST' && path === 'me/push/subscriptions') {
    return { id: 9, app: 'mobile', label: 'Safari on iPhone', kinds: ALL_ON, createdAt: '2026-12-25T00:00:00Z', lastOkAt: null } satisfies PushDevice
  }
  if (path === 'me/push/subscriptions') return method === 'GET' ? [] : undefined
  if (path === 'me/push/settings') return settings
  if (path === 'me/push/mutes/5') {
    settings = { ...settings, mutedGames: method === 'PUT' ? [{ id: 5, title: 'Tiny Town', threadId: 1 }] : [] }
    return settings
  }
  throw new Error(`no fake for ${method} ${path}`)
}

beforeEach(() => {
  calls = []
  subscribed = null
  settings = { kinds: ALL_ON, updatedAt: null, mutedGames: [] }
  localStorage.clear()
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = new URL(input, 'http://x').pathname.replace(/^\/api\//, '')
    calls.push(`${method} ${path}`)
    const body = answer(method, path)
    return body === undefined ? new Response(null, { status: 204 }) : Response.json(body)
  })
  usePushBrowser({
    support: () => 'ready',
    current: async () => subscribed,
    subscribe: async () => (subscribed = SUB),
    unsubscribe: async () => {
      calls.push('browser unsubscribe')
      subscribed = null
    },
    label: () => 'Safari on iPhone',
  })
  const app = createApp({})
  const pinia = createPinia()
  app.use(pinia).use(PiniaColada)
  setActivePinia(pinia)
})

describe('push store', () => {
  it('turns this phone on: subscribes and adds the device', async () => {
    const push = usePushStore()
    expect(await push.turnOn()).toBe(true)
    expect(push.thisId).toBe(9)
    expect(localStorage.getItem('cassy-push-device')).toBe('9')
    expect(calls).toContain('POST me/push/subscriptions')
  })

  it('turns this phone off: the server forgets it before the browser drops it', async () => {
    const push = usePushStore()
    await push.turnOn()
    calls = []
    await push.turnOff()
    expect(calls).toEqual(['DELETE me/push/subscriptions', 'browser unsubscribe'])
    expect(push.thisId).toBeNull()
  })

  it('mutes and unmutes a game', async () => {
    const push = usePushStore()
    await push.setMute(5, true)
    expect(push.isMuted(5)).toBe(true)
    await push.setMute(5, false)
    expect(push.isMuted(5)).toBe(false)
  })
})
