// The notification store (stores/push.ts) with a fake browser and a fake API:
// turning this phone on adds it to your devices, turning it off forgets it at
// the server before the browser drops it, the device list always comes back from
// the server (never edited in the app), and muting a game updates the list.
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
/** The fake server's device list, and the browser's next subscription number. */
let serverDevices: (PushDevice & { endpoint: string })[] = []
let nextSub = 1
let nextId = 9
/** When set, adding a device waits for it (a slow network). */
let slowAdd: Promise<void> | null = null
let settings: PushSettings = { kinds: ALL_ON, updatedAt: null, mutedGames: [] }

/**
 * The fake API's answers.
 * @param method - the HTTP method
 * @param path - the path after /api/
 */
function answer(method: string, path: string, body: { endpoint?: string } = {}): unknown {
  if (path === 'me') return { id: 7, name: 'Todd', level: 3, avatar: null, passwordBreached: false }
  if (path === 'push/key') return { publicKey: 'BKey' }
  const strip = ({ endpoint: _e, ...d }: PushDevice & { endpoint: string }): PushDevice => d
  if (method === 'POST' && path === 'me/push/subscriptions') {
    let row = serverDevices.find((d) => d.endpoint === body.endpoint)
    if (!row) {
      row = { id: nextId++, endpoint: body.endpoint!, app: 'mobile', label: 'Safari on iPhone', kinds: ALL_ON, createdAt: '2026-12-25T00:00:00Z', lastOkAt: null }
      serverDevices.push(row)
    }
    return strip(row)
  }
  if (method === 'DELETE' && path === 'me/push/subscriptions') {
    serverDevices = serverDevices.filter((d) => d.endpoint !== body.endpoint)
    return undefined
  }
  if (path === 'me/push/subscriptions') return serverDevices.map(strip)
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
  serverDevices = []
  nextSub = 1
  nextId = 9
  slowAdd = null
  settings = { kinds: ALL_ON, updatedAt: null, mutedGames: [] }
  localStorage.clear()
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = new URL(input, 'http://x').pathname.replace(/^\/api\//, '')
    calls.push(`${method} ${path}`)
    if (slowAdd && method === 'POST' && path === 'me/push/subscriptions') await slowAdd
    const body = answer(method, path, init?.body ? JSON.parse(String(init.body)) : {})
    return body === undefined ? new Response(null, { status: 204 }) : Response.json(body)
  })
  usePushBrowser({
    support: () => 'ready',
    current: async () => subscribed,
    // Each new subscription has its own endpoint, as a real browser's does.
    subscribe: async () => (subscribed = { ...SUB, endpoint: `${SUB.endpoint}${nextSub++}` }),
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
    expect(calls.slice(0, 2)).toEqual(['DELETE me/push/subscriptions', 'browser unsubscribe'])
    expect(push.thisId).toBeNull()
  })

  it('the device list comes back from the server after each on and off (it drifted on Android)', async () => {
    const push = usePushStore()
    await push.turnOn()
    expect(push.devices.data?.map((d) => d.id)).toEqual(serverDevices.map((d) => d.id))
    expect(push.thisDevice?.id).toBe(push.thisId)
    await push.turnOff()
    expect(push.devices.data).toEqual([])
    await push.turnOn()
    expect(push.devices.data?.map((d) => d.id)).toEqual(serverDevices.map((d) => d.id))
    expect(push.devices.data).toHaveLength(1)
    await push.turnOff()
    expect(push.devices.data).toEqual([])
    expect(push.otherDevices).toEqual([])
  })

  it("a check still under way when the phone is turned off can't turn it back on", async () => {
    const push = usePushStore()
    await push.turnOn()
    let answerNow = () => {}
    slowAdd = new Promise((resolve) => (answerNow = resolve))
    const checking = push.check() // the screen opening: re-adds this phone, slowly
    await vi.waitFor(() => expect(calls.at(-1)).toBe('POST me/push/subscriptions'))
    slowAdd = null
    await push.turnOff()
    answerNow() // its answer arrives after the phone was turned off
    await checking
    expect(push.thisId).toBeNull()
    expect(localStorage.getItem('cassy-push-device')).toBeNull()
  })

  it('mutes and unmutes a game', async () => {
    const push = usePushStore()
    await push.setMute(5, true)
    expect(push.isMuted(5)).toBe(true)
    await push.setMute(5, false)
    expect(push.isMuted(5)).toBe(false)
  })
})
