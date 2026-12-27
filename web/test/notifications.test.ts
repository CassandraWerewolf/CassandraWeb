// Notifications (step 7.5 part C) on the fake API (fakeApi.ts), with the browser's push
// calls replaced: turning on sends this browser's subscription and marks "this device";
// a kind and a name change are sent (a name with < or > can't be); unmuting is sent; the
// mute link shows only to someone with a device; logging out stops this device first.
// And the push worker (public/push/sw.js): it shows the notification and opens only paths
// on our own site.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { PushDevice, PushSettings } from 'cassy-shared/api'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import PageGate from '@/components/PageGate.vue'
import PushMuteLink from '@/components/PushMuteLink.vue'
import { browserPush, deviceLabel, rememberDevice, safePushPath, thisDevice } from '@/lib/push'
import { createSiteRouter } from '@/router'
import { useUserStore } from '@/stores/user'
import { fakeApi, PLAYER, type FakeApi } from './fakeApi'
// The worker's own text, as served from public/push/.
import WORKER_CODE from '../public/push/sw.js?raw'

const ALL_ON = { messages: true, mentionsThreads: true, dusk: true, dawn: true }
const phone: PushDevice = { id: 41, app: 'mobile', label: 'Safari on iPhone', kinds: ALL_ON, createdAt: '2026-12-20T15:04:00.000Z', lastOkAt: null }
const settings: PushSettings = { kinds: ALL_ON, updatedAt: null, mutedGames: [{ id: 77, title: 'Moon Game', threadId: 3400077 }] }
const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/test-1', keys: { p256dh: 'p', auth: 'a' } }
const realBrowser = { ...browserPush }

/**
 * The answers the page needs.
 * @param devices - your devices
 * @param publicKey - the server's key, or null: push is off there
 * @returns the fake API
 */
function pushApi(devices: PushDevice[], publicKey: string | null = 'BKey'): FakeApi {
  const api = fakeApi({ me: PLAYER })
  api.answers['GET push/key'] = { publicKey }
  api.answers['GET me/push/subscriptions'] = devices
  api.answers['GET me/push/settings'] = settings
  api.answers['POST me/push/subscriptions'] = { id: 42, app: 'desktop', label: 'Chrome on Mac', kinds: ALL_ON, createdAt: '2026-12-26T08:00:00.000Z', lastOkAt: null }
  api.answers['PUT me/push/subscriptions/41'] = { ...phone, kinds: { ...ALL_ON, messages: false } }
  api.answers['PUT me/push/subscriptions/41/label'] = { ...phone, label: 'Work phone' }
  api.answers['DELETE me/push/mutes/77'] = { ...settings, mutedGames: [] }
  api.answers['PUT me/push/mutes/77'] = settings
  api.answers['DELETE me/push/subscriptions'] = () => new Response(null, { status: 204 })
  return api
}

/** The browser's push calls, faked: off until subscribed. */
function fakeBrowser() {
  let sub: typeof SUB | null = null
  Object.assign(browserPush, {
    supported: () => true,
    permission: () => (sub ? 'granted' : 'default'),
    current: async () => sub,
    subscribe: vi.fn(async () => (sub = SUB)),
    unsubscribe: vi.fn(async () => {
      const e = sub?.endpoint ?? null
      sub = null
      return e
    }),
  })
}

/**
 * Mounts the site (gate, login dialog, real pages) at an address.
 * @param path - the address
 * @returns the mounted site
 */
async function mountAt(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, { global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives })] }, attachTo: document.body })
  await router.isReady()
  await settle()
  return wrapper
}
/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 6; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
/**
 * Presses a button by its text.
 * @param wrapper - the mounted site
 * @param text - the button's text
 */
async function press(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === text)
  expect(button, `no button "${text}"`).toBeDefined()
  await button!.trigger('click')
  await settle()
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)

describe('the Notifications page', () => {
  beforeEach(() => {
    localStorage.clear()
    fakeBrowser()
  })
  afterEach(() => {
    Object.assign(browserPush, realBrowser)
    document.body.innerHTML = ''
  })

  it('says so when push is off on the server', async () => {
    pushApi([phone], null)
    const wrapper = await mountAt('/notifications')
    expect(wrapper.text()).toContain("Notifications aren't set up on this server yet.")
    wrapper.unmount()
  })

  it('turns on: subscribes, sends the subscription as a desktop device, and marks this device', async () => {
    const api = pushApi([phone])
    const wrapper = await mountAt('/notifications')
    expect(wrapper.text()).toContain('Off for this browser.')
    api.answers['GET me/push/subscriptions'] = [phone, { id: 42, app: 'desktop', label: 'Chrome on Mac', kinds: ALL_ON, createdAt: '2026-12-26T08:00:00.000Z', lastOkAt: null }]
    await press(wrapper, 'Turn on notifications on this device')
    expect(browserPush.subscribe).toHaveBeenCalledWith('BKey')
    const [add] = sent(api, 'POST', 'me/push/subscriptions')
    expect(add!.body).toMatchObject({ endpoint: SUB.endpoint, keys: SUB.keys, app: 'desktop' })
    expect(thisDevice(PLAYER.id)).toBe(42)
    expect(wrapper.text()).toContain('(this device)')
    expect(wrapper.text()).toContain('On for this browser.')
    wrapper.unmount()
  })

  it('sends a kind switch, a rename (never with < or >) and an unmute', async () => {
    const api = pushApi([phone])
    const wrapper = await mountAt('/notifications')
    await wrapper.find('input[aria-label="New messages on Safari on iPhone"]').setValue(false)
    await settle()
    expect(sent(api, 'PUT', 'me/push/subscriptions/41').map((c) => c.body)).toEqual([{ kinds: { ...ALL_ON, messages: false } }])

    await wrapper.find('button[aria-label="Change the name of Safari on iPhone"]').trigger('click')
    await settle()
    const box = wrapper.findAllComponents({ name: 'VTextField' }).find((c) => c.props('label') === 'Name')!.find('input')
    await box.setValue('Work <b>phone</b>')
    await settle()
    const save = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === 'Save')!
    expect(save.attributes('disabled')).toBeDefined()
    await box.setValue('  Work phone ')
    await settle()
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', 'me/push/subscriptions/41/label').map((c) => c.body)).toEqual([{ label: 'Work phone' }])

    const unmute = wrapper.findAll('a').find((a) => a.text() === '[unmute]')!
    await unmute.trigger('click')
    await settle()
    expect(sent(api, 'DELETE', 'me/push/mutes/77')).toHaveLength(1)
    wrapper.unmount()
  })

  it('logging out stops this device first', async () => {
    const api = pushApi([phone])
    const wrapper = await mountAt('/notifications')
    await browserPush.subscribe('BKey')
    rememberDevice(PLAYER.id, 42)
    await useUserStore().logout()
    await settle()
    expect(sent(api, 'DELETE', 'me/push/subscriptions').map((c) => c.body)).toEqual([{ endpoint: SUB.endpoint }])
    const order = api.calls.map((c) => `${c.method} ${c.path}`)
    expect(order.indexOf('DELETE me/push/subscriptions')).toBeLessThan(order.indexOf('POST logout'))
    expect(thisDevice(PLAYER.id)).toBeNull()
    wrapper.unmount()
  })
})

describe('the mute link', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /**
   * Mounts the link alone, for game 77.
   * @returns the mounted link
   */
  async function mountLink() {
    const wrapper = mount(PushMuteLink, {
      props: { gameId: 77 },
      global: { plugins: [createPinia(), PiniaColada, createSiteRouter(createMemoryHistory()), createVuetify({ components, directives })] },
      attachTo: document.body,
    })
    await settle()
    return wrapper
  }

  it('shows only to someone with a device (or a muted game), and sends the change', async () => {
    const none = pushApi([])
    none.answers['GET me/push/settings'] = { ...settings, mutedGames: [] }
    let wrapper = await mountLink()
    expect(wrapper.text()).toBe('')
    wrapper.unmount()

    const api = pushApi([phone])
    api.answers['GET me/push/settings'] = { ...settings, mutedGames: [] }
    wrapper = await mountLink()
    expect(wrapper.text()).toContain('Mute notifications from this game')
    await wrapper.find('a').trigger('click')
    await settle()
    expect(sent(api, 'PUT', 'me/push/mutes/77')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('the push helpers', () => {
  it('opens only paths on our own site', () => {
    expect(safePushPath('/game/5/chat/6?thread=7')).toBe('/game/5/chat/6?thread=7')
    for (const bad of ['https://evil.example/', '//evil.example/x', '/\\evil.example', 'game/5', 5, null]) expect(safePushPath(bad)).toBeNull()
  })

  it('names a browser from its description', () => {
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36')).toBe('Chrome on Mac')
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0')).toBe('Firefox on Windows')
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1')).toBe('Safari on iPhone')
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/143.0 Safari/537.36 Edg/143.0')).toBe('Edge on Windows')
  })
})

describe('the push worker', () => {
  const ORIGIN = 'https://cassandrawerewolf.com'

  /**
   * Runs public/push/sw.js against a fake worker scope.
   * @param windows - the open tabs it can find
   * @returns its handlers and the fakes it called
   */
  function loadWorker(windows: { url: string; postMessage: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> }[] = []) {
    const handlers: Record<string, (e: unknown) => void> = {}
    const scope = {
      addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
      registration: { showNotification: vi.fn(async () => {}) },
      location: { origin: ORIGIN },
      clients: { matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => null) },
    }
    new Function('self', WORKER_CODE)(scope)
    return { handlers, scope }
  }
  /**
   * Fires an event and waits for what it asked to wait for.
   * @param handler - the worker's handler
   * @param event - the event's own fields
   */
  async function fire(handler: (e: unknown) => void, event: object) {
    const waits: Promise<unknown>[] = []
    handler({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }

  it('shows the notification with its tag; a path off our site becomes the front page', async () => {
    const { handlers, scope } = loadWorker()
    await fire(handlers.push!, { data: { json: () => ({ title: 'Cassandra', body: 'New messages in Moon Game', path: '/game/5/chat/6', tag: 'room-6' }) } })
    expect(scope.registration.showNotification).toHaveBeenCalledWith('Cassandra', expect.objectContaining({ body: 'New messages in Moon Game', tag: 'room-6', data: { path: '/game/5/chat/6' } }))
    await fire(handlers.push!, { data: { json: () => ({ title: 'x', body: 'y', path: 'https://evil.example/', tag: 't' }) } })
    expect(scope.registration.showNotification).toHaveBeenLastCalledWith('x', expect.objectContaining({ data: { path: '/' } }))
  })

  it('a click asks an open tab of the site to go there, else opens one', async () => {
    const tab = { url: `${ORIGIN}/ranks`, postMessage: vi.fn(), focus: vi.fn(async () => null) }
    const app = { url: `${ORIGIN}/m/`, postMessage: vi.fn(), focus: vi.fn(async () => null) }
    let w = loadWorker([app, tab])
    const close = vi.fn()
    await fire(w.handlers.notificationclick!, { notification: { close, data: { path: '/game/5/chat/6' } } })
    expect(close).toHaveBeenCalled()
    expect(tab.postMessage).toHaveBeenCalledWith({ type: 'cassy-push-open', path: '/game/5/chat/6' })
    expect(tab.focus).toHaveBeenCalled()
    expect(app.postMessage).not.toHaveBeenCalled()

    w = loadWorker([])
    await fire(w.handlers.notificationclick!, { notification: { close, data: { path: '//evil.example/x' } } })
    expect(w.scope.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`)
  })

  it("a click on the app's notification leaves its path for the app; the site's leaves none", async () => {
    const notes = new Map<string, Response>()
    const open = vi.fn(async () => ({ put: async (key: string, value: Response) => void notes.set(key, value) }))
    vi.stubGlobal('caches', { open })
    try {
      const app = { url: `${ORIGIN}/m/`, postMessage: vi.fn(), focus: vi.fn(async () => null) }
      const w = loadWorker([app])
      await fire(w.handlers.notificationclick!, { notification: { close: vi.fn(), data: { path: '/game/5/chat/6' } } })
      expect(open).not.toHaveBeenCalled()
      await fire(w.handlers.notificationclick!, { notification: { close: vi.fn(), data: { path: '/m/chat/6' } } })
      expect(open).toHaveBeenCalledWith('cassandra-push-open')
      expect(await notes.get('/pending')!.json()).toEqual({ path: '/m/chat/6', at: expect.any(Number) })
      expect(app.postMessage).toHaveBeenCalledWith({ type: 'cassy-push-open', path: '/m/chat/6' })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

