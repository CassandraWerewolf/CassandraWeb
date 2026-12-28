// The self-update rule (src/lib/appUpdate.ts) and the takeover of old installed
// copies (public/sw-takeover.js, run here in a stand-in service worker global).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { announceThenReload, pageBusy, updateReloader, UPDATE_NOTICE_MS } from '@/lib/appUpdate'
import takeoverCode from '../public/sw-takeover.js?raw'

describe('updateReloader', () => {
  it('reloads at once when nothing is in the way', () => {
    const page = { reload: vi.fn(), busy: () => false }
    updateReloader(page, true).taken()
    expect(page.reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads on the first install', () => {
    const page = { reload: vi.fn(), busy: () => false }
    const u = updateReloader(page, false)
    u.taken()
    u.back()
    expect(page.reload).not.toHaveBeenCalled()
    expect(u.pending).toBe(false)
  })

  it('waits while busy, then reloads once when the app comes back', () => {
    let busy = true
    const page = { reload: vi.fn(), busy: () => busy }
    const u = updateReloader(page, true)
    u.taken()
    expect(page.reload).not.toHaveBeenCalled()
    expect(u.pending).toBe(true)
    u.back() // still typing
    expect(page.reload).not.toHaveBeenCalled()
    busy = false
    u.back()
    u.back()
    expect(page.reload).toHaveBeenCalledTimes(1)
  })

  it('does nothing on coming back with no update waiting', () => {
    const page = { reload: vi.fn(), busy: () => false }
    updateReloader(page, true).back()
    expect(page.reload).not.toHaveBeenCalled()
  })
})

describe('announceThenReload', () => {
  afterEach(() => vi.useRealTimers())

  it('says "Updating Cassandra…" first, and reloads 2 seconds later', () => {
    vi.useFakeTimers()
    const show = vi.fn()
    const reload = vi.fn()
    announceThenReload(show, reload)
    expect(show).toHaveBeenCalledTimes(1)
    expect(reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(UPDATE_NOTICE_MS - 1)
    expect(reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(UPDATE_NOTICE_MS).toBe(2000)
  })
})

describe('pageBusy', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('is quiet with nothing focused and nothing open', () => {
    document.body.innerHTML = '<button>Go</button>'
    expect(pageBusy()).toBe(false)
  })

  it('is busy while a text box has the focus', () => {
    document.body.innerHTML = '<textarea></textarea>'
    document.querySelector('textarea')!.focus()
    expect(pageBusy()).toBe(true)
  })

  it('is busy while a sheet, dialog or the drawer is open', () => {
    document.body.innerHTML = '<div class="v-overlay v-overlay--active"></div>'
    expect(pageBusy()).toBe(true)
  })
})

/** Runs sw-takeover.js against stand-in caches and windows; returns its two events. */
function takeover(cached: Record<string, string[]>) {
  const store = new Map(Object.entries(cached).map(([name, urls]) => [name, [...urls]]))
  const caches = {
    keys: async () => [...store.keys()],
    has: async (name: string) => store.has(name),
    delete: async (name: string) => store.delete(name),
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, [])
      const urls = store.get(name)!
      return {
        keys: async () => urls.map((url) => ({ url })),
        put: async (url: string) => void urls.push(new URL(url, 'https://example.test').href),
      }
    },
  }
  const windows = [{ url: 'https://example.test/m/chat/5', navigate: vi.fn(async () => null) }]
  const clients = { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => windows) }
  const handlers: Record<string, (event: { waitUntil(p: Promise<unknown>): void }) => void> = {}
  const self = { clients, addEventListener: (type: string, fn: (typeof handlers)[string]) => (handlers[type] = fn) }
  new Function('self', 'caches', 'clients', takeoverCode)(self, caches, clients)

  /** Fires one event and waits for the work it hands to waitUntil, and what follows it. */
  async function fire(type: string) {
    let work: Promise<unknown> = Promise.resolve()
    handlers[type]!({ waitUntil: (p) => (work = p) })
    await work
    await new Promise((resolve) => setTimeout(resolve, 0)) // what it does after
  }
  return { fire, store, clients, windows }
}

describe('sw-takeover.js', () => {
  it('reloads the windows of a phone that had a pre-rebuild copy, once', async () => {
    const t = takeover({ 'workbox-precache-v2-https://example.test/m/': ['https://example.test/m/index.html?__WB_REVISION__=1'] })
    await t.fire('install')
    expect(t.store.has('cassandra-takeover')).toBe(true)
    await t.fire('activate')
    expect(t.clients.claim).toHaveBeenCalledTimes(1)
    expect(t.windows[0]!.navigate).toHaveBeenCalledWith('https://example.test/m/chat/5')
    expect(t.store.has('cassandra-takeover')).toBe(false)
    await t.fire('activate') // a later activation: no second reload
    expect(t.windows[0]!.navigate).toHaveBeenCalledTimes(1)
  })

  it('leaves a new copy alone (its page is kept as /m/, not /m/index.html)', async () => {
    const t = takeover({ 'cassandra-page': ['https://example.test/m/'], 'workbox-precache-v2': ['https://example.test/m/assets/app.js'] })
    await t.fire('install')
    await t.fire('activate')
    expect(t.store.has('cassandra-takeover')).toBe(false)
    expect(t.clients.claim).not.toHaveBeenCalled()
    expect(t.windows[0]!.navigate).not.toHaveBeenCalled()
  })
})
