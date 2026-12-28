// The one login (stores/user.ts, components/LoginDialog.vue, PageGate.vue and
// the page check in router.ts), on the real routes with stand-in pages and a
// fake API. Above all: logging in from any address lands on that same address,
// with its data reloaded (bug #168 on the old site).
import { useQueryCache } from '@pinia/colada'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TAB_CHANNEL } from '@/stores/user'
import { ADMIN, fakeApi, fakeBroadcast, PASSWORD, PLAYER } from './fakeApi'
import { dialog, mountSite } from './site'

let unmount: (() => void) | null = null
const broadcast = fakeBroadcast()
beforeEach(() => {
  broadcast.reset()
  fakeBroadcast()
})
afterEach(() => {
  unmount?.()
  unmount = null
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  window.history.replaceState({}, '', '/')
})

async function site(path: string) {
  const s = await mountSite(path)
  unmount = s.unmount
  return s
}

const LOGIN_REQUIRED = 'Login Required'

describe('the page check', () => {
  it('public pages show to everyone; the first page waits for /api/me', async () => {
    const api = fakeApi()
    const s = await site('/ranks')
    expect(s.page()).toContain('/ranks for nobody')
    expect(api.calls[0]!.path).toBe('me')
    expect(s.user.loggedIn).toBe(false)
  })

  it('a page that needs a login shows Login Required in its place, with the dialog open, and loads nothing', async () => {
    const api = fakeApi()
    const s = await site('/test/members?tab=2#notes')
    expect(s.page()).toContain(LOGIN_REQUIRED)
    expect(s.page()).not.toContain('stand-in')
    expect(dialog().open()).toBe(true)
    expect(api.dataLoads()).toBe(0)
    expect(s.router.currentRoute.value.fullPath).toBe('/test/members?tab=2#notes')
  })

  it('a level too low shows Access Denied', async () => {
    fakeApi({ me: PLAYER })
    const s = await site('/test/staff')
    expect(s.page()).toContain('Access Denied')
    expect(dialog().open()).toBe(false)
  })

  it('already logged in: the page shows at once, its data loaded as you', async () => {
    fakeApi({ me: ADMIN })
    const s = await site('/test/staff')
    expect(s.page()).toContain('/test/staff for Admin')
  })
})

describe("the page's own login (the server writes /api/me's answer into it)", () => {
  /** Puts the server's login tag into the page, as server/src/web/page.ts fills it. */
  function pageLogin(text: string) {
    const tag = document.createElement('script')
    tag.type = 'application/json'
    tag.id = 'cassy-me'
    tag.textContent = text
    document.body.append(tag)
  }
  const askedMe = (api: ReturnType<typeof fakeApi>) => api.calls.some((c) => c.path === 'me')

  it('logged in: the page shows at once, without asking /api/me, and the tag is gone', async () => {
    const api = fakeApi({ me: ADMIN })
    pageLogin(JSON.stringify(ADMIN))
    const s = await site('/test/staff')
    expect(s.page()).toContain('/test/staff for Admin')
    expect(askedMe(api)).toBe(false)
    expect(document.getElementById('cassy-me')).toBeNull()
  })

  it('logged out: Login Required at once, without asking /api/me', async () => {
    const api = fakeApi()
    pageLogin('null')
    const s = await site('/test/members')
    expect(s.page()).toContain(LOGIN_REQUIRED)
    expect(askedMe(api)).toBe(false)
  })

  it('none in the page (development, a blocked user): the app asks /api/me as before', async () => {
    for (const text of ['', '__CASSY_ME__', '{"id":"x"}']) {
      const api = fakeApi({ me: PLAYER })
      pageLogin(text)
      const s = await site('/ranks')
      expect(askedMe(api)).toBe(true)
      expect(s.user.loggedIn).toBe(true)
      unmount?.()
      unmount = null
    }
  })
})

describe('logging in keeps you on the same address, with its data reloaded', () => {
  it.each([
    ['the front page', '/'],
    ['a game', '/game/123'],
    ['a tally by voter', '/game/123/tally?by=voter'],
    ['the vote log', '/game/123/votes'],
    ['a player', '/player/Some%20One'],
    ['games played', '/player/Some%20One/games-played'],
    ['games modded', '/player/Some%20One/games-modded'],
    ['a page that needs a login, with a query and #', '/test/members?tab=2#notes'],
    ['a staff page, as an admin', '/test/staff'],
  ])('%s (%s)', async (_label, path) => {
    const api = fakeApi()
    const s = await site(path)
    if (!dialog().open()) {
      s.user.openLogin()
      await flushPromises()
    }
    const loadsBefore = api.dataLoads()
    await dialog().logIn('Admin', PASSWORD)
    expect(s.router.currentRoute.value.fullPath).toBe(path)
    expect(s.page()).toContain(`${path} for Admin`)
    expect(api.dataLoads()).toBeGreaterThan(loadsBefore)
    expect(dialog().open()).toBe(false)
    expect(s.user).toMatchObject({ name: 'Admin', level: 1, loggedIn: true, isAdmin: true })
  })

  it('an old address that redirects (the inverted tally) keeps its query too', async () => {
    fakeApi()
    const s = await site('/game/9/tally_inverted?day=2')
    s.user.openLogin()
    await flushPromises()
    await dialog().logIn('Player One', PASSWORD)
    expect(s.router.currentRoute.value.fullPath).toBe('/game/9/tally?day=2&by=voter')
    expect(s.page()).toContain('for Player One')
  })

  it('a player on a staff page: Login Required, then Access Denied after logging in', async () => {
    fakeApi()
    const s = await site('/test/staff')
    expect(s.page()).toContain(LOGIN_REQUIRED)
    await dialog().logIn('Player One', PASSWORD)
    expect(s.page()).toContain('Access Denied')
    expect(s.router.currentRoute.value.fullPath).toBe('/test/staff')
  })

  it('"Permanent Login" is sent as remember', async () => {
    const api = fakeApi()
    await site('/test/members')
    await dialog().logIn('Player One', PASSWORD, true)
    expect(api.calls.find((c) => c.path === 'login')!.body).toEqual({ name: 'Player One', password: PASSWORD, remember: true })
  })
})

describe('the login dialog', () => {
  it.each([
    ['a wrong password', null, "That user name and password don't match."],
    [
      'too many logins',
      () => new Response(JSON.stringify({ error: 'throttled', message: 'Too many failed logins. Please wait 15 minutes and try again.' }), { status: 429, headers: { 'Retry-After': '900' } }),
      'Too many failed logins. Please wait 15 minutes and try again.',
    ],
    ['blocked', () => new Response(JSON.stringify({ error: 'blocked', message: 'This user has been blocked from the Cassandra site.' }), { status: 403 }), 'This user has been blocked from the Cassandra site.'],
    ['no answer', () => Promise.reject(new TypeError('offline')) as unknown as Response, "Couldn't reach Cassandra. Check your connection and try again."],
  ])("shows the server's message: %s; clears the password; stays open", async (_label, loginAnswer, message) => {
    const api = fakeApi()
    if (loginAnswer) api.loginAnswer = loginAnswer
    const s = await site('/test/members')
    await dialog().logIn('Player One', 'wrong')
    expect(dialog().open()).toBe(true)
    expect(dialog().error()).toBe(message)
    expect(dialog().password()!.value).toBe('')
    expect(dialog().name()!.value).toBe('Player One')
    expect(s.page()).toContain(LOGIN_REQUIRED)
  })

  it('asks for both fields before calling the API', async () => {
    const api = fakeApi()
    await site('/test/members')
    await dialog().logIn('', '')
    expect(dialog().error()).toBe('Enter your user name and password.')
    expect(api.calls.some((c) => c.path === 'login')).toBe(false)
  })
})

describe('logging out, and a login that ends', () => {
  it('on a page that needs a login: back to Login Required, at the same address', async () => {
    const api = fakeApi({ me: PLAYER })
    const s = await site('/test/members')
    expect(s.page()).toContain('for Player One')
    await s.user.logout()
    await flushPromises()
    // Saved choices may still be on their way (stores/prefs.ts); the page asks for nothing more.
    expect(api.calls.filter((c) => c.path !== 'me/prefs').at(-1)).toMatchObject({ method: 'POST', path: 'logout' })
    expect(s.page()).toContain(LOGIN_REQUIRED)
    expect(s.router.currentRoute.value.fullPath).toBe('/test/members')
  })

  it("on a public page: the page's data reloads as logged out", async () => {
    fakeApi({ me: PLAYER })
    const s = await site('/ranks')
    await s.user.logout()
    await flushPromises()
    expect(s.page()).toContain('/ranks for nobody')
    expect(s.user.loggedIn).toBe(false)
  })

  it('a failed logout says so and changes nothing', async () => {
    const api = fakeApi({ me: PLAYER })
    api.logoutFails = true
    const s = await site('/ranks')
    await s.user.logout()
    expect(s.user.loggedIn).toBe(true)
    expect(s.user.notice).toBe("Couldn't reach Cassandra. Check your connection and try again.")
  })

  it('a login that expires mid-visit: the next call says so, the page turns into Login Required', async () => {
    const api = fakeApi({ me: PLAYER })
    const s = await site('/test/members')
    api.me = null
    // The page's data reloads (e.g. a live update) and the API answers 401.
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'logged_out', message: 'Please log in.' }), { status: 401 }))
    await s.wrapper.vm.$.appContext.app.runWithContext(() => useQueryCache().invalidateQueries({ key: ['page'] }))
    await flushPromises()
    expect(s.page()).toContain(LOGIN_REQUIRED)
    expect(s.user.notice).toBe('Your login has ended. Please log in again.')
  })

  it('blocked: shown logged out, with the message', async () => {
    const api = fakeApi({ me: PLAYER })
    api.blockNext = true
    const s = await site('/ranks')
    expect(s.user.loggedIn).toBe(false)
    expect(s.user.notice).toBe('This user has been blocked from the Cassandra site.')
  })
})

describe('other tabs', () => {
  it('a login is announced to the other tabs', async () => {
    fakeApi()
    const s = await site('/ranks')
    const other = new BroadcastChannel(TAB_CHANNEL)
    const heard: unknown[] = []
    other.onmessage = (e) => heard.push(e.data)
    s.user.openLogin()
    await flushPromises()
    await dialog().logIn('Player One', PASSWORD)
    expect(heard).toEqual(['login'])
  })

  it('when another tab logs in or out, this one reloads who you are and its data', async () => {
    const api = fakeApi()
    const s = await site('/ranks')
    expect(s.page()).toContain('for nobody')
    api.me = PLAYER // logged in in the other tab: the cookie is shared
    new BroadcastChannel(TAB_CHANNEL).postMessage('login')
    await flushPromises()
    await flushPromises()
    expect(s.user.name).toBe('Player One')
    expect(s.page()).toContain('/ranks for Player One')
  })

  it('a login in another tab closes the dialog that Login Required opened here', async () => {
    const api = fakeApi()
    const s = await site('/test/members?tab=2')
    expect(s.page()).toContain(LOGIN_REQUIRED)
    expect(dialog().open()).toBe(true)
    api.me = PLAYER // logged in in the other tab: the cookie is shared
    new BroadcastChannel(TAB_CHANNEL).postMessage('login')
    await flushPromises()
    await flushPromises()
    expect(s.page()).not.toContain(LOGIN_REQUIRED)
    expect(s.page()).toContain('/test/members?tab=2 for Player One')
    expect(dialog().open()).toBe(false)
  })
})

describe('the ?level= preview (development only)', () => {
  it('lowers the level shown, never raises it', async () => {
    window.history.replaceState({}, '', '/?level=3')
    fakeApi({ me: ADMIN })
    const s = await site('/test/staff')
    expect(s.user).toMatchObject({ level: 3, isAdmin: false })
    expect(s.page()).toContain('Access Denied')
  })

  it('cannot raise a player', async () => {
    window.history.replaceState({}, '', '/?level=1')
    fakeApi({ me: PLAYER })
    const s = await site('/ranks')
    expect(s.user).toMatchObject({ level: 3, isAdmin: false })
  })

  it('is ignored in a production build', async () => {
    vi.stubEnv('DEV', false)
    window.history.replaceState({}, '', '/?level=3')
    fakeApi({ me: ADMIN })
    const s = await site('/ranks')
    expect(s.user).toMatchObject({ level: 1, isAdmin: true })
  })

  it('logged out stays logged out', async () => {
    window.history.replaceState({}, '', '/?level=1')
    fakeApi()
    const s = await site('/ranks')
    expect(s.user).toMatchObject({ level: 0, loggedIn: false })
  })
})
