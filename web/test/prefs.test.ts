// Your choices follow you (step 7.0): kept in the browser while logged out, with
// your account while logged in (stores/prefs.ts), column widths always in the
// browser. Uses the fake API (fakeApi.ts).
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useFooterStore } from '@/stores/footer'
import { usePrefsStore } from '@/stores/prefs'
import { useTablesStore } from '@/stores/tables'
import { fakeApi, PASSWORD, PLAYER, type FakeApi } from './fakeApi'
import { dialog, mountSite } from './site'

const FOOTER = 'cassandra.footer'
const TABLES = 'cassandra.tables'
const local = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null')
const prefsPuts = (api: FakeApi) => api.calls.filter((c) => c.path === 'me/prefs' && c.method === 'PUT')

async function logIn(site: Awaited<ReturnType<typeof mountSite>>) {
  site.user.openLogin()
  await flushPromises()
  await dialog().logIn(PLAYER.name, PASSWORD)
  await flushPromises()
  await flushPromises()
}

describe('saved choices', () => {
  let api: FakeApi
  beforeEach(() => {
    localStorage.clear()
    api = fakeApi()
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('logged out: kept in this browser, nothing sent', async () => {
    const site = await mountSite('/')
    const footer = useFooterStore(site.pinia)
    footer.setShown('stats' as never, false)
    expect(local(FOOTER)).toEqual({ hidden: ['stats'] })
    expect(api.calls.some((c) => c.path === 'me/prefs')).toBe(false)
    site.unmount()
  })

  it("a first login sends this browser's choices to the account", async () => {
    localStorage.setItem(FOOTER, JSON.stringify({ hidden: ['links'] }))
    const site = await mountSite('/')
    useFooterStore(site.pinia)
    await logIn(site)
    expect(prefsPuts(api)).toHaveLength(1)
    expect(api.prefs[PLAYER.id]!.prefs).toMatchObject({ version: 1, footer: { hidden: ['links'] } })
    site.unmount()
  })

  it("the account's choices win; changes go to the account, not the browser; logging out brings the browser's back", async () => {
    localStorage.setItem(FOOTER, JSON.stringify({ hidden: ['links'] }))
    api.prefs[PLAYER.id] = { prefs: { version: 1, footer: { hidden: ['stats'] } }, updatedAt: '2026-12-25T00:00:00.000Z' }
    const site = await mountSite('/')
    const footer = useFooterStore(site.pinia)
    await logIn(site)
    expect(footer.hidden).toEqual(['stats'])
    expect(prefsPuts(api)).toHaveLength(0) // showing the account's choices sends nothing back

    footer.setShown('stats' as never, true)
    await usePrefsStore(site.pinia).flush()
    expect(prefsPuts(api)).toHaveLength(1)
    expect(api.prefs[PLAYER.id]!.prefs).toMatchObject({ footer: { hidden: [] } })
    expect(local(FOOTER)).toEqual({ hidden: ['links'] }) // the logged-out layout is untouched

    await site.user.logout()
    await flushPromises()
    expect(footer.hidden).toEqual(['links'])
    site.unmount()
  })

  it('a store opened after logging in shows the account\'s choices at once', async () => {
    api.prefs[PLAYER.id] = { prefs: { version: 1, tables: { hidden: { 'front.x': ['players'] } } }, updatedAt: '2026-12-25T00:00:00.000Z' }
    const site = await mountSite('/')
    await logIn(site)
    expect(usePrefsStore(site.pinia).mode).toBe('account')
    const tables = useTablesStore(site.pinia)
    expect(tables.isColumnShown('front.x', 'players', true)).toBe(false)
    site.unmount()
  })

  it('column widths stay in the browser, even logged in; the account never gets them', async () => {
    api.prefs[PLAYER.id] = { prefs: { version: 1 }, updatedAt: '2026-12-25T00:00:00.000Z' }
    const site = await mountSite('/')
    const tables = useTablesStore(site.pinia)
    await logIn(site)
    tables.setWidths('front.x', { title: 222 })
    await flushPromises()
    expect(local(TABLES).widths).toEqual({ 'front.x': { title: 222 } })
    tables.setColumnShown('front.x', 'players', true, false)
    await usePrefsStore(site.pinia).flush()
    const sent = api.prefs[PLAYER.id]!.prefs as { tables: Record<string, unknown> }
    expect(sent.tables).not.toHaveProperty('widths')
    expect(sent.tables.hidden).toEqual({ 'front.x': ['players'] })
    site.unmount()
  })
})
