// A stand-in for the API (fetch replaced): /api/me, /api/login, /api/logout,
// and /api/data, a test page's data (who it was loaded for), which shows when
// a page reloads its data. Also a BroadcastChannel that only reaches the same test.
import type { Me } from 'cassy-shared/api'
import { vi } from 'vitest'

export const PLAYER: Me = { id: 3, name: 'Player One', level: 3, avatar: '/avatars/3-55.webp' }
export const ADMIN: Me = { id: 1, name: 'Admin', level: 1, avatar: null }
/** The password the fake accepts for every user. */
export const PASSWORD = 'secret pw'

export interface Call {
  method: string
  path: string
  headers: Record<string, string>
  body: unknown
}

export interface FakeApi {
  /** Who the browser's login cookie belongs to. */
  me: Me | null
  /** Users the login accepts, by name. */
  users: Me[]
  calls: Call[]
  /** The next /api/me answers 401 blocked (and logs out), as the server does once. */
  blockNext: boolean
  /** Logins answer this instead (e.g. 429 throttled). */
  loginAnswer: (() => Response) | null
  /** /api/logout fails (network). */
  logoutFails: boolean
  /** How many times /api/data was asked. */
  dataLoads: () => number
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

export function fakeApi(start: Partial<Pick<FakeApi, 'me' | 'users'>> = {}): FakeApi {
  const api: FakeApi = {
    me: start.me ?? null,
    users: start.users ?? [PLAYER, ADMIN],
    calls: [],
    blockNext: false,
    loginAnswer: null,
    logoutFails: false,
    dataLoads: () => api.calls.filter((c) => c.path === 'data').length,
  }
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const path = String(input).replace(/^\/api\//, '')
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    api.calls.push({ method: init.method ?? 'GET', path, headers: { ...(init.headers as Record<string, string>) }, body })
    switch (path) {
      case 'me':
        if (api.blockNext) {
          api.blockNext = false
          api.me = null
          return json(401, { error: 'blocked', message: 'This user has been blocked from the Cassandra site.' })
        }
        return api.me ? json(200, api.me) : json(401, { error: 'logged_out', message: 'Please log in.' })
      case 'login': {
        if (api.loginAnswer) return api.loginAnswer()
        const user = api.users.find((u) => u.name === body?.name)
        if (!user || body?.password !== PASSWORD) return json(401, { error: 'bad_credentials', message: "That user name and password don't match." })
        api.me = user
        return json(200, user)
      }
      case 'logout':
        if (api.logoutFails) throw new TypeError('network down')
        api.me = null
        return new Response(null, { status: 204 })
      case 'data':
        return json(200, api.me)
      default:
        return json(404, { error: 'not_found', message: 'Not found.' })
    }
  })
  return api
}

/** BroadcastChannel for tests: reaches the other channels opened since the last reset. */
export function fakeBroadcast(): { reset: () => void } {
  let open: FakeChannel[] = []
  class FakeChannel {
    onmessage: ((e: { data: unknown }) => void) | null = null
    constructor(readonly name: string) {
      open.push(this)
    }
    postMessage(data: unknown) {
      for (const c of open) if (c !== this && c.name === this.name) queueMicrotask(() => c.onmessage?.({ data }))
    }
    close() {
      open = open.filter((c) => c !== this)
    }
  }
  vi.stubGlobal('BroadcastChannel', FakeChannel)
  return { reset: () => (open = []) }
}
