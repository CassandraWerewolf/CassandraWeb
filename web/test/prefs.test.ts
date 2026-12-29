// Saved choices stay in each browser (Todd, 2026-12-29: each device keeps its own
// layout): logged in or out, every choice goes to localStorage and nothing is sent to
// the server. Uses the fake API (fakeApi.ts).
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useFooterStore } from '@/stores/footer'
import { useFrontPageStore } from '@/stores/frontPage'
import { usePlayerPageStore } from '@/stores/playerPage'
import { useTablesStore } from '@/stores/tables'
import { fakeApi, PASSWORD, PLAYER, type FakeApi } from './fakeApi'
import { dialog, mountSite } from './site'

const local = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null')
const asksForPrefs = (api: FakeApi) => api.calls.some((c) => c.path.startsWith('me/prefs'))

async function logIn(site: Awaited<ReturnType<typeof mountSite>>) {
  site.user.openLogin()
  await flushPromises()
  await dialog().logIn(PLAYER.name, PASSWORD)
  await flushPromises()
  await flushPromises()
}

describe('saved choices stay in this browser', () => {
  let api: FakeApi
  beforeEach(() => {
    localStorage.clear()
    api = fakeApi()
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('logged in: every kind of choice is kept in the browser, and nothing goes to the server', async () => {
    const site = await mountSite('/')
    await logIn(site)
    useFooterStore(site.pinia).setShown('stats' as never, false)
    const front = useFrontPageStore(site.pinia)
    front.move(front.layout[1]!.id, -1)
    front.saveFilter('Mine')
    usePlayerPageStore(site.pinia).hideEmpty = true
    const tables = useTablesStore(site.pinia)
    tables.setColumnShown('front.x', 'players', true, false)
    tables.setWidths('front.x', { title: 222 })
    await flushPromises()
    expect(local('cassandra.footer')).toEqual({ hidden: ['stats'] })
    expect(local('cassandra.frontPage').layout[0].id).toBe(front.layout[0]!.id)
    expect(local('cassandra.frontPage').savedFilters.map((f: { name: string }) => f.name)).toEqual(['Mine'])
    expect(local('cassandra.playerPage').hideEmpty).toBe(true)
    expect(local('cassandra.tables')).toMatchObject({ hidden: { 'front.x': ['players'] }, widths: { 'front.x': { title: 222 } } })
    expect(asksForPrefs(api)).toBe(false)
    site.unmount()
  })

  it("logging in and out leaves this browser's choices as they are", async () => {
    localStorage.setItem('cassandra.footer', JSON.stringify({ hidden: ['links'] }))
    const site = await mountSite('/')
    const footer = useFooterStore(site.pinia)
    await logIn(site)
    expect(footer.hidden).toEqual(['links'])
    await site.user.logout()
    await flushPromises()
    expect(footer.hidden).toEqual(['links'])
    expect(asksForPrefs(api)).toBe(false)
    site.unmount()
  })
})
