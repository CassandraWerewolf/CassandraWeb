// The list pages on the API (step 7.1): each asks its endpoint and draws the answer,
// shows the server's message when a load fails, and a page that needs a login asks
// for nothing until there is one. Real routes, the page gate and the fake API
// (fakeApi.ts).
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import type { Front, FrontGame, FrontSignup, ModeratedGame, Stats, StatResult, TimezoneChart, WotwWeek } from 'cassy-shared/api'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import PageGate from '@/components/PageGate.vue'
import { createSiteRouter } from '@/router'
import { ADMIN, fakeApi, json, PLAYER, type FakeApi } from './fakeApi'

const mod = { id: 40, name: 'Hollowmere' }
const running: FrontGame = {
  id: 501, number: 1714, threadId: 3400501, title: 'Whispering Pines', complex: 'Medium', phase: 'night', day: 3,
  dusk: '18:00', dawn: '18:30', dayMinutes: null, nightMinutes: null, moderators: [mod], winner: null,
}
const fast: FrontGame = { ...running, id: 502, number: 1715, threadId: 3400502, title: 'Fast Game: Lantern Row', dusk: null, dawn: null, dayMinutes: 90, nightMinutes: 30 }
const signup: FrontSignup = {
  id: 503, threadId: 3400503, title: 'Moonrise over Kettle Creek', complex: 'Low', whenFull: true, startDate: null,
  dusk: '14:00', dawn: '15:00', dayMinutes: null, nightMinutes: null, automod: false, players: 13, maxPlayers: 13, moderators: [mod],
}
const front: Front = {
  inProgressFast: [fast], inProgressStandard: [running], recentlyEnded: [],
  signupFast: [], signupStandard: [], signupWhenFull: [signup],
}

/** Mounts the site (gate, login dialog, real pages) at an address. */
async function mountAt(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, {
    // As the site's plugin: every row on one page (no 10-row pages).
    global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives, defaults: { VDataTable: { itemsPerPage: -1 } } })] },
    attachTo: document.body,
  })
  await router.isReady()
  await settle()
  return { wrapper, router }
}

/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 4; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}

const asked = (api: FakeApi, path: string, method = 'GET') => api.calls.some((c) => c.path === path && c.method === method)

describe('the list pages', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('front page, logged out: the lists, times as the old page wrote them, no markers and no My Games', async () => {
    const api = fakeApi()
    api.answers['GET front'] = front
    const { wrapper } = await mountAt('/')
    const text = wrapper.text()
    expect(text).toContain('Whispering Pines')
    expect(text).toContain('6:00 PM')
    expect(text).toContain('01:30') // the fast game's day length
    expect(text).toContain('Full/13')
    expect(text).not.toContain('My Games')
    expect(text).not.toContain("Only games I'm in")
    expect(asked(api, 'front/markers')).toBe(false)
    wrapper.unmount()
  })

  it('front page, logged in: your markers show, and My Games lists your game', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['GET front'] = front
    api.answers['GET front/markers'] = [{ gameId: 501, signedUp: true, newChat: true, needsReplacement: false, result: null }]
    const { wrapper } = await mountAt('/')
    expect(asked(api, 'front/markers')).toBe(true)
    expect(wrapper.text()).toContain('My Games')
    expect(wrapper.text()).toContain("Only games I'm in")
    expect(wrapper.find('img[alt="New chat messages"]').exists()).toBe(true)
    expect(wrapper.findAll('img[alt="You\'re in this game"]').length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('front page, logged in: an ended game shows its winner; your result is hidden until turned on', async () => {
    const api = fakeApi({ me: PLAYER })
    const ended: FrontGame = { ...running, id: 504, number: 1700, threadId: 3400504, title: 'Ashfall Hollow', winner: 'Evil' }
    api.answers['GET front'] = { ...front, recentlyEnded: [ended] }
    api.answers['GET front/markers'] = [{ gameId: 504, signedUp: true, newChat: false, needsReplacement: false, result: 'Lost' }]
    const { wrapper } = await mountAt('/')
    const row = wrapper.findAll('tr').find((r) => r.text().includes('Ashfall Hollow'))
    expect(row?.text()).toContain('Evil')
    expect(row?.text()).not.toContain('Lost')
    wrapper.unmount()
  })

  it('front page: a failed load shows the server message', async () => {
    const api = fakeApi()
    api.answers['GET front'] = () => json(503, { error: 'db_down', message: "Cassandra's database isn't answering." })
    const { wrapper } = await mountAt('/')
    expect(wrapper.text()).toContain("Cassandra's database isn't answering.")
    wrapper.unmount()
  })

  it('a game list asks for its type and links to the others', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['GET games?type=good'] = [
      { id: 9, number: 1700, threadId: 3400009, title: 'Harvest Moon', complex: 'Low', status: 'Finished', phase: 'day', day: 4, winner: 'Good', moderators: [mod] },
    ]
    const { wrapper } = await mountAt('/games?type=good')
    expect(asked(api, 'games?type=good')).toBe(true)
    expect(wrapper.text()).toContain('All Games Won by Good (1)')
    expect(wrapper.text()).toContain('Harvest Moon')
    expect(wrapper.find('a[href="/games?type=evil"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('a page that needs a login asks for nothing while logged out', async () => {
    const api = fakeApi()
    const { wrapper } = await mountAt('/stats?stat=9')
    expect(wrapper.text()).toContain('Login Required')
    expect(api.calls.some((c) => c.path.startsWith('stats'))).toBe(false)
    wrapper.unmount()
  })

  it('Fun Stats: the counts across the top, and the stat in the address', async () => {
    const api = fakeApi({ me: PLAYER })
    const stats: Stats = {
      counts: { all: 3582, evil: 1490, good: 1702, other: 388, inProgress: 2 },
      stats: [{ id: 9, title: 'Most games played', rowCount: 1802, refreshedAt: '2026-12-25T15:00:00Z' }],
    }
    const result: StatResult = {
      id: 9, title: 'Most games played', rowCount: 1802, refreshedAt: '2026-12-25T15:00:00Z',
      columns: [{ key: 'player', label: 'Player', kind: 'player' }, { key: 'games', label: 'Games', kind: 'int' }],
      rows: [{ player: { id: 7, name: 'Ashwood' }, games: 212 }],
    }
    api.answers['GET stats'] = stats
    api.answers['GET stats/9?top=25'] = result
    const { wrapper } = await mountAt('/stats?stat=9&top=25')
    const counts = wrapper.findAll('.counts th').map((th) => th.text())
    expect(counts).toEqual(['Total', 'Won by Evil', 'Won by Good', 'Other type of game', 'In Progress'])
    expect(wrapper.find('.counts a[href="/games?type=evil"]').text()).toBe('1,490')
    expect(asked(api, 'stats/9?top=25')).toBe(true)
    expect(wrapper.text()).toContain('Ashwood')
    expect(wrapper.text()).toContain('(1 of 1,802)')
    wrapper.unmount()
  })

  it('Wolf of the Week: players get the list; staff and admins also get the form, which posts', async () => {
    const weeks: WotwWeek[] = [{ id: 1, num: 412, startDate: '2026-12-21', threadId: 3399001, player: { id: 7, name: 'Ashwood' } }]
    const player = fakeApi({ me: PLAYER })
    player.answers['GET wotw'] = weeks
    let page = await mountAt('/wotw')
    expect(page.wrapper.text()).toContain('Ashwood')
    expect(page.wrapper.text()).not.toContain('Add Wolf of the Week')
    page.wrapper.unmount()

    const admin = fakeApi({ me: ADMIN })
    admin.answers['GET wotw'] = weeks
    page = await mountAt('/wotw')
    expect(page.wrapper.text()).toContain('Add Wolf of the Week')
    await page.wrapper.find('form').trigger('submit')
    await settle()
    expect(page.wrapper.text()).toContain('Choose the wolf.')
    expect(asked(admin, 'wotw', 'POST')).toBe(false)
    page.wrapper.unmount()
  })

  it('My Stuff: [delete] asks first, then deletes and reloads the list', async () => {
    const api = fakeApi({ me: PLAYER })
    const games: ModeratedGame[] = [{ id: 77, threadId: 3400777, title: 'Lanterns at Dusk', status: 'Sign-up', startDate: '2027-01-08T06:00:00Z' }]
    api.answers['GET me/games'] = games
    api.answers['DELETE games/77'] = { deleted: 77 }
    const { wrapper } = await mountAt('/me/games')
    expect(wrapper.text()).toContain('Lanterns at Dusk (Start Date: Jan 8, 2027)')
    const del = wrapper.findAll('a').find((a) => a.text() === '[delete]')!
    await del.trigger('click')
    await settle()
    expect(asked(api, 'games/77', 'DELETE')).toBe(false)
    const confirm = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Delete')!
    confirm.click()
    await settle()
    expect(asked(api, 'games/77', 'DELETE')).toBe(true)
    expect(api.calls.filter((c) => c.path === 'me/games').length).toBe(2)
    wrapper.unmount()
  })

  it('the time zone chart shows only zones with people, plus BGG time, and the people in each', async () => {
    const api = fakeApi({ me: PLAYER })
    const chart: TimezoneChart = {
      zones: [
        { zone: 'R', gmt: -5, description: 'Eastern' },
        { zone: 'S', gmt: -6, description: 'Central' },
        { zone: 'U', gmt: -8, description: 'Pacific' },
      ],
      people: [{ id: 7, name: 'Ashwood', zone: 'R' }, { id: 3, name: 'Player One', zone: 'R' }],
    }
    api.answers['GET timezones'] = chart
    const { wrapper } = await mountAt('/timezones')
    const text = wrapper.text()
    expect(text).toContain('Eastern')
    expect(text).toContain('Central')
    expect(text).not.toContain('Pacific')
    expect(text).toContain('BGG Time')
    expect(wrapper.find('.font-weight-bold a').text()).toBe('Player One') // your own name, bold
    wrapper.unmount()
  })

  it('ranks: Top 25 unless the address says otherwise, and the choice goes into the address', async () => {
    const api = fakeApi()
    const played = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, name: `Player${i + 1}`, games: 300 - i, rank: i + 1 }))
    api.answers['GET ranks'] = { played, moderated: [{ id: 40, name: 'Hollowmere', games: 30, rank: 1 }] }
    const { wrapper, router } = await mountAt('/ranks')
    const names = () => wrapper.findAll('a').map((a) => a.text()).filter((t) => /^Player\d+$/.test(t))
    expect(names()).toHaveLength(25)
    expect(wrapper.text()).toContain('Player Ranks (25 of 30)')
    expect(wrapper.text()).toContain('Moderator Ranks (1 of 1)')
    await wrapper.findAll('input[type="radio"]').find((r) => (r.element as HTMLInputElement).value === 'all')!.setValue(true)
    await settle()
    expect(router.currentRoute.value.fullPath).toBe('/ranks?top=all')
    expect(names()).toHaveLength(30)
    await router.replace('/ranks?top=10')
    await settle()
    expect(names()).toEqual(played.slice(0, 10).map((p) => p.name))
    wrapper.unmount()
  })

  it('ranks and active players are public', async () => {
    const api = fakeApi()
    api.answers['GET ranks'] = { played: [{ id: 7, name: 'Ashwood', games: 212, rank: 1 }], moderated: [{ id: 40, name: 'Hollowmere', games: 30, rank: 1 }] }
    api.answers['GET active'] = { players: [{ id: 7, name: 'Ashwood' }], moderators: [mod] }
    let page = await mountAt('/ranks')
    expect(page.wrapper.text()).toContain('Hollowmere')
    page.wrapper.unmount()
    page = await mountAt('/active')
    expect(page.wrapper.text()).toContain('Players (1)')
    expect(page.wrapper.text()).toContain('Moderators (1)')
    page.wrapper.unmount()
    expect(api.calls.some((c) => c.path === 'me' && c.method === 'GET')).toBe(true)
  })
})
