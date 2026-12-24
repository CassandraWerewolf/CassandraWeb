// The shared API client (shared/src/client): headers, answers checked against
// their shape, errors, and the "your login ended" signal.
import { Me } from 'cassy-shared/api'
import { apiCall, ApiError, login, logout, me, onLoginEnded, type LoginEnded } from 'cassy-shared/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeApi, PASSWORD, PLAYER } from './fakeApi'

let ended: LoginEnded[]
beforeEach(() => {
  ended = []
  onLoginEnded((e) => ended.push(e))
})
afterEach(() => vi.unstubAllGlobals())

const answer = (r: () => Response | Promise<Response>) => vi.stubGlobal('fetch', vi.fn(async () => r()))
const errorOf = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as ApiError)

describe('apiCall', () => {
  it('sends X-Cassy-Request on everything but GET, JSON bodies, and the cookie (same origin)', async () => {
    const api = fakeApi({ me: PLAYER })
    await me()
    await login({ name: 'Player One', password: PASSWORD, remember: true })
    await logout()
    expect(api.calls.map((c) => [c.method, c.path, c.headers['X-Cassy-Request'] ?? null, c.headers['Content-Type'] ?? null])).toEqual([
      ['GET', 'me', null, null],
      ['POST', 'login', '1', 'application/json'],
      ['POST', 'logout', '1', null],
    ])
    expect(api.calls[1]!.body).toEqual({ name: 'Player One', password: PASSWORD, remember: true })
  })

  it('asks for the cookie to be sent and nothing cached', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(PLAYER), { status: 200 }))
    vi.stubGlobal('fetch', f)
    await apiCall('GET', 'me', undefined, Me)
    expect(f).toHaveBeenCalledWith('/api/me', expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }))
  })

  it('refuses an answer of the wrong shape', async () => {
    answer(() => new Response(JSON.stringify({ id: 'three' })))
    expect(await errorOf(apiCall('GET', 'me', undefined, Me))).toMatchObject({ status: 200, code: 'bad_answer' })
  })

  it("passes on the API's code and message, and Retry-After", async () => {
    answer(() => new Response(JSON.stringify({ error: 'throttled', message: 'Too many failed logins. Please wait 15 minutes and try again.' }), { status: 429, headers: { 'Retry-After': '900' } }))
    const err = await errorOf(apiCall('POST', 'login', {}, Me))
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 429, code: 'throttled', retryAfter: 900, message: 'Too many failed logins. Please wait 15 minutes and try again.' })
  })

  it('an error page that is not JSON, and no answer at all', async () => {
    answer(() => new Response('<html>Bad Gateway</html>', { status: 502 }))
    expect(await errorOf(apiCall('GET', 'me', undefined, Me))).toMatchObject({ status: 502, code: 'server_error', message: 'Something went wrong (502). Please try again.' })
    answer(() => Promise.reject(new TypeError('offline')))
    expect(await errorOf(apiCall('GET', 'me', undefined, Me))).toMatchObject({ status: 0, code: 'network', message: "Couldn't reach Cassandra. Check your connection and try again." })
  })

  it('a 401 logged_out or blocked announces that the login ended; other errors do not', async () => {
    answer(() => new Response(JSON.stringify({ error: 'logged_out', message: 'Please log in.' }), { status: 401 }))
    await errorOf(apiCall('GET', 'games/1', undefined, Me))
    answer(() => new Response(JSON.stringify({ error: 'forbidden', message: "You don't have access to this." }), { status: 403 }))
    await errorOf(apiCall('GET', 'games/1', undefined, Me))
    answer(() => new Response(JSON.stringify({ error: 'bad_credentials', message: 'no' }), { status: 401 }))
    await errorOf(apiCall('POST', 'login', {}, Me))
    expect(ended).toEqual([{ reason: 'logged_out', message: 'Please log in.' }])
  })
})

describe('me, login, logout', () => {
  it('me: the user, or null when logged out (not announced: that is an ordinary answer)', async () => {
    const api = fakeApi({ me: PLAYER })
    expect(await me()).toEqual(PLAYER)
    api.me = null
    expect(await me()).toBeNull()
    expect(ended).toEqual([])
  })

  it('me: blocked answers null and is announced', async () => {
    const api = fakeApi({ me: PLAYER })
    api.blockNext = true
    expect(await me()).toBeNull()
    expect(ended).toEqual([{ reason: 'blocked', message: 'This user has been blocked from the Cassandra site.' }])
  })

  it('login: the user, or the error', async () => {
    fakeApi()
    expect(await login({ name: 'Player One', password: PASSWORD, remember: false })).toEqual(PLAYER)
    expect(await errorOf(login({ name: 'Player One', password: 'wrong', remember: false }))).toMatchObject({ status: 401, code: 'bad_credentials' })
    expect(ended).toEqual([])
  })

  it('logout: nothing back', async () => {
    fakeApi({ me: PLAYER })
    expect(await logout()).toBeUndefined()
  })
})
