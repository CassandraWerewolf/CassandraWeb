// The physics setup page (step 7.6) on the fake API (fakeApi.ts): a game with a setup opens
// on its Players tab; a game without one (not every game uses physics) offers only the tabs
// that start one, and a reader is told it doesn't use physics; a refusal is shown word for
// word; "Process now" sends the kind of orders.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import type { GameSummary, PhysicsSetup } from 'cassy-shared/api'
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
import { fakeApi, json, PLAYER, type FakeApi } from './fakeApi'

const THREAD = 3500901
const GAME = 901
const summary: GameSummary = {
  id: GAME, number: 1901, title: 'Lanterns of Millbrook', status: 'In Progress', effectiveStatus: 'In Progress', parent: null,
  threadId: THREAD, phase: 'day', day: 2, startDate: '2026-12-01T00:00:00.000Z', endDate: null, calendarEnd: null,
  startsWhenFull: false, speed: 'Standard', dusk: '18:00', dawn: '09:00', dayMinutes: null, nightMinutes: null, gameDays: null,
  maxPlayers: 8, complex: 'Medium', description: null, winner: null, autoVt: 'No', voteByAlias: false, aliases: 'None',
  automodId: null, seats: { total: 2, alive: 2 }, posts: 10, nextScan: null, lastCollected: null, lastArticle: null,
  chatRooms: 3, moderators: [{ id: PLAYER.id, name: PLAYER.name, posts: 2 }], subthreads: [], wolfys: [],
  you: { canEdit: true, canClose: false, isParticipant: true, isCurrentPlayer: false, canUseChat: true, hasSeat: false, needToConfirm: false, canNote: true },
}
const seat = (id: number, name: string, locId: number | null): PhysicsSetup['seats'][number] => ({
  id, name, alias: null, dead: false, locId, moves: 1, moveLimit: null, itemLimit: null, modChatId: null,
})
/** A setup with one location, a player standing in it and an item; `open`: the moderators may change it. */
const world = (open = true): PhysicsSetup => ({
  settings: { moveLimit: 2, itemLimit: null, resetMoves: 'dawn', byAlias: false, open },
  schedule: [{ type: 'movement', frequency: 'hourly', minute: 15, hour: null, lastRun: null }],
  locations: [{ id: 21, name: 'Village Square', description: '<b>Cobbles</b>', comment: null, roomId: 801, subgameId: null, visibility: 'Full', lock: 'Off' }],
  exits: [],
  templates: [{ id: 31, name: 'Lantern', description: null, visibility: 'obvious', mobility: 'mobile', roomId: null, roomAlias: null, roomColor: null }],
  items: [{ id: 61, templateId: 31, name: 'Lantern', description: null, visibility: 'obvious', mobility: 'mobile', roomId: null, roomAlias: null, roomColor: null, seatId: 1001, userId: null, locId: null }],
  seats: [seat(1001, 'Rowan', 21), seat(1002, 'Briar', null)],
  rooms: [{ id: 801, name: 'Village Square' }],
  subthreads: [],
  people: [],
})
/** The same game with nothing set up. */
const bare = (open = true): PhysicsSetup => ({ ...world(open), schedule: [], locations: [], exits: [], templates: [], items: [], seats: [seat(1001, 'Rowan', null)] })

/**
 * The answers the page needs.
 * @param setup - the setup the game has
 * @returns the fake API
 */
function physicsApi(setup: PhysicsSetup): FakeApi {
  const api = fakeApi({ me: PLAYER })
  api.answers[`GET games/${GAME}`] = summary
  api.answers[`GET threads/${THREAD}`] = api.answers[`GET games/${GAME}`]
  api.answers[`GET games/${GAME}/physics`] = setup
  return api
}

/**
 * Mounts the site (gate, login dialog, real pages) at the game's physics page.
 * @returns the mounted site
 */
async function mountPage() {
  const history = createMemoryHistory()
  history.replace(`/game/${THREAD}/physics`)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, { global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives })] }, attachTo: document.body })
  await router.isReady()
  await settle()
  return wrapper
}
/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 8; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)
const tabs = () => [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim())
/**
 * Clicks a button by its text, wherever it is drawn (menus are drawn outside the page).
 * @param text - the button's text
 */
async function press(text: string) {
  const button = [...document.querySelectorAll('button, [role="tab"]')].find((b) => b.textContent?.trim().startsWith(text)) as HTMLElement | undefined
  expect(button, `no button "${text}"`).toBeDefined()
  button!.click()
  await settle()
}

describe('the physics setup page', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('opens a game with a setup on its Players tab, each tab with its count', async () => {
    physicsApi(world())
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Physics Setup for Lanterns of Millbrook')
    expect(tabs()).toEqual(['Players (2)', 'Locations (1)', 'Exits (0)', 'Items (1)', 'Templates (1)', 'Orders', 'Settings'])
    expect(wrapper.text()).toContain('Rowan')
    expect(wrapper.text()).toContain('Village Square')
    expect(wrapper.text()).toContain('Lantern')
    wrapper.unmount()
  })

  it('offers a game without a setup only what starts one: Locations, and copy or import', async () => {
    physicsApi(bare())
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain("This game doesn't use physics yet.")
    expect(tabs()).toEqual(['Locations (0)', 'Settings'])
    await press('Settings')
    expect(wrapper.text()).toContain('Copy from another game')
    expect(wrapper.text()).toContain('Import a JSON file')
    expect(wrapper.text()).not.toContain('Move limit')
    expect(wrapper.text()).not.toContain('Download as a JSON file')
    wrapper.unmount()
  })

  it("tells a reader a game without a setup doesn't use physics", async () => {
    physicsApi(bare(false))
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain("This game doesn't use physics.")
    expect(tabs()).toEqual([])
    wrapper.unmount()
  })

  it('a reader of a setup gets no editors', async () => {
    physicsApi(world(false))
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('only the game\'s moderators can change it')
    expect(document.querySelector('[aria-label="Change Rowan"]')).toBeNull()
    wrapper.unmount()
  })

  it("shows the server's refusal word for word", async () => {
    const api = physicsApi(world())
    const message = 'A player stands there: move them first.'
    api.answers[`DELETE games/${GAME}/physics/locations/21`] = () => json(409, { error: 'location_occupied', message })
    const wrapper = await mountPage()
    await press('Locations')
    ;(document.querySelector('[aria-label="Delete Village Square"]') as HTMLElement).click()
    await settle()
    await press('Delete')
    expect(sent(api, 'DELETE', `games/${GAME}/physics/locations/21`)).toHaveLength(1)
    expect(document.body.textContent).toContain(message)
    wrapper.unmount()
  })

  it('"Process now" carries out the waiting orders of that kind', async () => {
    const api = physicsApi(world())
    api.answers[`POST games/${GAME}/physics/run`] = { done: 3, refused: 1 }
    const wrapper = await mountPage()
    await press('Settings')
    await press('Process now')
    expect(sent(api, 'POST', `games/${GAME}/physics/run`)[0]?.body).toEqual({ kind: 'moves' })
    expect(wrapper.text()).toContain('Move orders: 3 carried out, 1 refused.')
    wrapper.unmount()
  })
})
