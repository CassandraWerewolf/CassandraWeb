// The live stream in the browser: the shared client (cassy-shared/client,
// live.ts) with a stand-in EventSource, and the shared store (cassy-shared/queries
// liveStore.ts, which both apps use) that refreshes a game's queries (gathered
// for LIVE_REFRESH_MS, each once), reloads everything after a reset, and opens a
// new stream when someone else logs in;
// with the mobile app's options, no stream while logged out and a reload when
// someone else logs in.
import { PiniaColada, useQuery } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { openLive, type LiveHandlers } from 'cassy-shared/client'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { gameKey, useLiveStore } from '@/stores/live'
import { useUserStore } from '@/stores/user'
import { keys, LIVE_REFRESH_MS, type LiveStartOptions } from 'cassy-shared/queries'
import { ADMIN, fakeApi, fakeBroadcast, PASSWORD, PLAYER } from './fakeApi'

/** EventSource for tests: records what was opened; a test sends events or refuses it. */
class FakeSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  static all: FakeSource[] = []
  readyState = FakeSource.CONNECTING
  onerror: (() => void) | null = null
  private readonly listeners = new Map<string, ((e: MessageEvent) => void)[]>()
  private lastEventId = ''

  constructor(
    readonly url: string,
    readonly init?: EventSourceInit,
  ) {
    FakeSource.all.push(this)
  }

  addEventListener(name: string, fn: (e: MessageEvent) => void) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn])
  }

  /** Sends an event as the server would (an id, like the browser's, stays until the next one). */
  send(name: string, data: unknown, id?: number) {
    this.readyState = FakeSource.OPEN
    if (id !== undefined) this.lastEventId = String(id)
    const raw = typeof data === 'string' ? data : JSON.stringify(data)
    for (const fn of this.listeners.get(name) ?? []) fn({ data: raw, lastEventId: this.lastEventId } as MessageEvent)
  }

  /** The server refused it (a 429 or 503): the browser gives up on it. */
  refuse() {
    this.readyState = FakeSource.CLOSED
    this.onerror?.()
  }

  /** The connection dropped: the browser reconnects by itself. */
  drop() {
    this.readyState = FakeSource.CONNECTING
    this.onerror?.()
  }

  close() {
    this.readyState = FakeSource.CLOSED
    this.closed = true
  }
  closed = false
}

const Source = FakeSource as unknown as typeof EventSource
const latest = () => FakeSource.all[FakeSource.all.length - 1]!

beforeEach(() => {
  FakeSource.all = []
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the shared client (openLive)', () => {
  it('opens /api/live with the cookies, and passes each event on, checked', () => {
    const got: string[] = []
    const handlers: LiveHandlers = {
      hello: (d) => got.push(`hello ${d.stream}`),
      game: (d) => got.push(`game ${d.gameId}`),
      typing: (d) => got.push(`typing ${d.name}`),
    }
    const live = openLive(handlers, { EventSource: Source })
    const s = latest()
    expect(s.url).toBe('/api/live')
    expect(s.init).toEqual({ withCredentials: true })
    s.send('hello', { stream: 'abc', position: 4 })
    s.send('game', { gameId: 9 }, 5)
    s.send('game', { gameId: 'nine' }, 6) // the wrong shape: ignored
    s.send('game', 'not json', 7) // not JSON: ignored
    s.send('typing', { roomId: 1, name: 'Wolf 1', color: null })
    expect(got).toEqual(['hello abc', 'game 9', 'typing Wolf 1'])
    expect(live.streamId).toBe('abc')
    expect(live.lastId).toBe('7')
    live.close()
    expect(s.closed).toBe(true)
  })

  it('another room: a new stream with that room, resuming after the last event; the old one is closed and ignored', () => {
    const games: number[] = []
    const live = openLive({ game: (d) => games.push(d.gameId!) }, { EventSource: Source, room: 650 })
    const first = latest()
    expect(first.url).toBe('/api/live?room=650')
    first.send('game', { gameId: 1 }, 41)
    live.setRoom(651)
    const second = latest()
    expect(first.closed).toBe(true)
    expect(second.url).toBe('/api/live?room=651&after=41')
    first.send('game', { gameId: 2 }, 42)
    second.send('game', { gameId: 3 }, 42)
    expect(games).toEqual([1, 3])
    live.setRoom(651)
    expect(FakeSource.all).toHaveLength(2)
    live.setRoom(null)
    expect(latest().url).toBe('/api/live?after=42')
    live.close()
  })

  it('a dropped stream is the browser’s to reconnect; a refused one is tried again, more slowly each time', () => {
    vi.useFakeTimers()
    const live = openLive({}, { EventSource: Source, retryMs: [1000, 5000] })
    latest().send('ping', {}, 3)
    latest().drop()
    vi.advanceTimersByTime(10_000)
    expect(FakeSource.all).toHaveLength(1)

    latest().refuse()
    vi.advanceTimersByTime(999)
    expect(FakeSource.all).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(FakeSource.all).toHaveLength(2)
    expect(latest().url).toBe('/api/live?after=3')
    latest().refuse()
    vi.advanceTimersByTime(4999)
    expect(FakeSource.all).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(FakeSource.all).toHaveLength(3)
    latest().refuse()
    vi.advanceTimersByTime(5000)
    expect(FakeSource.all).toHaveLength(4)

    // A hello means it worked: the next refusal waits the shortest time again.
    latest().send('hello', { stream: 's', position: 3 })
    latest().refuse()
    vi.advanceTimersByTime(1000)
    expect(FakeSource.all).toHaveLength(5)

    // Closed: no more tries.
    latest().refuse()
    live.close()
    vi.advanceTimersByTime(60_000)
    expect(FakeSource.all).toHaveLength(5)
  })

  it('onStatus: up at each hello, down at each error, whether the browser reconnects or gives up', () => {
    vi.useFakeTimers()
    const seen: boolean[] = []
    const live = openLive({}, { EventSource: Source, retryMs: [1000], onStatus: (up) => seen.push(up) })
    expect(seen).toEqual([])
    latest().send('hello', { stream: 's', position: 1 })
    latest().drop()
    latest().send('hello', { stream: 's2', position: 1 })
    latest().refuse()
    expect(seen).toEqual([true, false, true, false])
    vi.advanceTimersByTime(1000)
    latest().send('hello', { stream: 's3', position: 1 })
    expect(seen).toEqual([true, false, true, false, true])
    live.close()
  })

  it('typing: the open room and this stream, at most once every 2 seconds; nothing without a room or before hello', async () => {
    const api = fakeApi()
    let now = 10_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const live = openLive({}, { EventSource: Source })
    await live.typing()
    live.setRoom(651)
    await live.typing()
    expect(api.calls).toEqual([])
    latest().send('hello', { stream: 'stream-1', position: 0 })
    await live.typing().catch(() => {})
    now += 1999
    await live.typing().catch(() => {})
    now += 1
    await live.typing().catch(() => {})
    expect(api.calls.map((c) => [c.method, c.path, c.body, c.headers['X-Cassy-Request']])).toEqual([
      ['POST', 'live/typing', { room: 651, stream: 'stream-1' }, '1'],
      ['POST', 'live/typing', { room: 651, stream: 'stream-1' }, '1'],
    ])
    live.close()
  })
})

describe('the web store (stores/live.ts)', () => {
  // Refreshes wait LIVE_REFRESH_MS: only setTimeout is faked, so flushPromises still works.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  /** Lets the gathered refreshes go out, and their loads finish. */
  async function settle() {
    await vi.advanceTimersByTimeAsync(LIVE_REFRESH_MS)
    await flushPromises()
  }

  /** A page showing two games' data, the front page, the Discord count and who is logged in, with load counters. */
  async function mountWithQueries(me: typeof PLAYER | null, options?: LiveStartOptions) {
    vi.stubGlobal('EventSource', Source)
    fakeBroadcast()
    const api = fakeApi({ me })
    const loads = { game5: 0, game6: 0, front: 0, discord: 0 }
    const Page = defineComponent({
      setup() {
        const g5 = useQuery({ key: [...gameKey(5), 'tally'], query: async () => ++loads.game5 })
        const g6 = useQuery({ key: [...gameKey(6), 'tally'], query: async () => ++loads.game6 })
        const front = useQuery({ key: keys.front, query: async () => ++loads.front })
        const discord = useQuery({ key: keys.discord, query: async () => ++loads.discord })
        return () => h('div', `${g5.data.value} ${g6.data.value} ${front.data.value} ${discord.data.value}`)
      },
    })
    const pinia = createPinia()
    const wrapper = mount(Page, { global: { plugins: [pinia, PiniaColada] } })
    await flushPromises()
    const live = useLiveStore(pinia)
    const user = useUserStore(pinia)
    await live.start(options)
    await flushPromises()
    return { api, loads, live, user, wrapper }
  }

  it('opens one stream once it knows who you are; a game note refreshes that game only', async () => {
    const { api, loads, live, wrapper } = await mountWithQueries(PLAYER)
    expect(FakeSource.all).toHaveLength(1)
    expect(api.calls.filter((c) => c.path === 'me')).toHaveLength(1)
    await live.start()
    expect(FakeSource.all).toHaveLength(1)
    expect(loads).toEqual({ game5: 1, game6: 1, front: 1, discord: 1 })

    latest().send('game', { gameId: 5 }, 1)
    await settle()
    expect(loads).toEqual({ game5: 2, game6: 1, front: 2, discord: 1 })
    latest().send('orders', { gameId: 6 }, 2)
    await settle()
    expect(loads).toEqual({ game5: 2, game6: 2, front: 3, discord: 1 })
    wrapper.unmount()
    live.stop()
  })

  it('a burst of events (a stream catching up) refreshes each query once, after LIVE_REFRESH_MS', async () => {
    const { loads, live, wrapper } = await mountWithQueries(PLAYER)
    for (let id = 1; id <= 30; id++) latest().send('game', { gameId: id % 2 ? 5 : 6 }, id)
    await flushPromises()
    expect(loads).toEqual({ game5: 1, game6: 1, front: 1, discord: 1 })
    await settle()
    expect(loads).toEqual({ game5: 2, game6: 2, front: 2, discord: 1 })
    // Another burst after that is gathered again.
    latest().send('game', { gameId: 5 }, 31)
    latest().send('game', { gameId: 5 }, 32)
    await settle()
    expect(loads).toEqual({ game5: 3, game6: 2, front: 3, discord: 1 })
    wrapper.unmount()
    live.stop()
  })

  it('reset: everything but who you are reloads', async () => {
    const { api, loads, live, wrapper } = await mountWithQueries(PLAYER)
    latest().send('reset', {}, 9)
    await settle()
    expect(loads).toEqual({ game5: 2, game6: 2, front: 2, discord: 2 })
    expect(api.calls.filter((c) => c.path === 'me')).toHaveLength(1)
    wrapper.unmount()
    live.stop()
  })

  it('login: who you are reloads; when that changed, a new stream replaces the old one', async () => {
    const { api, live, wrapper } = await mountWithQueries(PLAYER)
    const first = latest()
    // The login ended elsewhere: the server says so on the stream.
    api.me = null
    first.send('login', {})
    await settle()
    expect(api.calls.filter((c) => c.path === 'me')).toHaveLength(2)
    expect(first.closed).toBe(true)
    expect(FakeSource.all).toHaveLength(2)
    wrapper.unmount()
    live.stop()
  })

  it('logging in in this tab opens a stream for the new user', async () => {
    const { live, user, wrapper } = await mountWithQueries(null)
    expect(FakeSource.all).toHaveLength(1)
    await user.login({ name: ADMIN.name, password: PASSWORD, remember: false })
    await flushPromises()
    expect(FakeSource.all).toHaveLength(2)
    expect(FakeSource.all[0]!.closed).toBe(true)
    wrapper.unmount()
    live.stop()
  })

  it('up: down at an error, up again at the next hello', async () => {
    const { live, wrapper } = await mountWithQueries(PLAYER)
    latest().send('hello', { stream: 's', position: 1 })
    expect(live.up).toBe(true)
    latest().drop()
    expect(live.up).toBe(false)
    latest().send('hello', { stream: 's', position: 2 })
    expect(live.up).toBe(true)
    wrapper.unmount()
    live.stop()
  })

  it('wake: a stream that is down reconnects at once; a connected one is left alone', async () => {
    const { live, wrapper } = await mountWithQueries(PLAYER)
    latest().send('hello', { stream: 's', position: 1 })
    live.wake()
    expect(FakeSource.all).toHaveLength(1)
    latest().refuse() // the server refused it: the next try would wait
    live.wake()
    expect(FakeSource.all).toHaveLength(2)
    wrapper.unmount()
    live.stop()
  })

  it("the mobile app's options: no stream while logged out; one once you log in", async () => {
    const { live, user, wrapper } = await mountWithQueries(null, { loggedOut: false, onUserChange: 'reload' })
    expect(FakeSource.all).toHaveLength(0)
    await user.login({ name: ADMIN.name, password: PASSWORD, remember: false })
    await flushPromises()
    expect(FakeSource.all).toHaveLength(1)
    wrapper.unmount()
    live.stop()
  })

  it("the mobile app's options: someone else logged in elsewhere reloads the page", async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    const { api, live, wrapper } = await mountWithQueries(PLAYER, { loggedOut: false, onUserChange: 'reload' })
    api.me = ADMIN
    latest().send('login', {})
    await settle()
    expect(reload).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    live.stop()
  })

  it('the chat screens listen with on(); the room travels with the stream', async () => {
    const { live, wrapper } = await mountWithQueries(PLAYER)
    const typed: string[] = []
    const stop = live.on('typing', (d) => typed.push(d.name))
    latest().send('typing', { roomId: 651, name: 'Wolf 1', color: '#aa0000' })
    stop()
    latest().send('typing', { roomId: 651, name: 'Wolf 2', color: null })
    expect(typed).toEqual(['Wolf 1'])
    live.setRoom(651)
    expect(latest().url).toBe('/api/live?room=651')
    wrapper.unmount()
    live.stop()
  })
})
