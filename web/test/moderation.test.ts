// The moderator tools on the game page (step 7.4) and "Add a New Game": who gets
// them, and what each editor sends. Real routes, the page gate and the fake API
// (fakeApi.ts); each test checks the request body against the API's shapes.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { GameEdit, GameSeat, GameSeats, GameSummary, SeatOrderSetup } from 'cassy-shared/api'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import PageGate from '@/components/PageGate.vue'
import { createSiteRouter } from '@/router'
import { ADMIN, fakeApi, json, PLAYER, type FakeApi } from './fakeApi'

const THREAD = 3400601
const GAME = 601
const MOD = { ...PLAYER, id: 40, name: 'Hollowmere' }
const editorYou = { canEdit: true, canClose: false, isParticipant: true, isCurrentPlayer: false, canUseChat: true, hasSeat: false, needToConfirm: false, canNote: true }
const summary: GameSummary = {
  id: GAME, number: 1720, title: 'Lantern Bay', status: 'In Progress', effectiveStatus: 'In Progress', parent: null,
  threadId: THREAD, phase: 'day', day: 2, startDate: '2026-12-01T00:00:00.000Z', endDate: null, calendarEnd: null,
  startsWhenFull: false, speed: 'Standard', dusk: '16:00', dawn: '17:00', dayMinutes: null, nightMinutes: null, gameDays: null,
  maxPlayers: 12, complex: 'Medium', description: null, winner: null, autoVt: 'lhlv', voteByAlias: false, aliases: 'None',
  automodId: null, seats: { total: 2, alive: 2 }, posts: 40, nextScan: null, lastCollected: null, lastArticle: null,
  chatRooms: 0, moderators: [{ id: MOD.id, name: MOD.name, posts: 5 }], subthreads: [], wolfys: [], you: editorYou,
}
const edit: GameEdit = {
  id: GAME, title: 'Lantern Bay', status: 'In Progress', parentId: null, threadId: THREAD, phase: 'day', day: 2,
  start: '2026-12-01T00:00:00.000Z', end: null, startsWhenFull: false, approxLength: 14, maxPlayers: 12, complexity: 'Medium',
  description: null, speed: 'Standard', dusk: '16:00', dawn: '17:00', dayMinutes: null, nightMinutes: null, winner: null,
  settings: { aliasDisplay: 'None', voteByAlias: false, physByAlias: false, missingHours: null, dawnChatReset: false },
  voteCounter: { mode: 'lhlv', nightfall: true, noKill: true },
  moderators: [{ id: MOD.id, name: MOD.name }],
  you: { isModerator: true, canClose: false },
}
function seat(seatId: number, holders: [number, string][]): GameSeat {
  return {
    seatId,
    holders: holders.map(([id, name], i) => ({ id, name, holderNumber: i + 1, period: i ? 'Day' : null, number: i ? 2 : null, posts: 10 })),
    mine: false, alias: null, aliasColor: null, roleName: 'Villager', roleType: 'Villager', side: 'Good', resultOverride: null,
    automodRoleId: null, modComment: null, myComment: null, deathPhase: 'Alive', deathDay: null, needReplace: false,
    needToConfirm: false, lastPostAt: null, missing: false,
  }
}
const seats: GameSeats = {
  seats: [seat(901, [[77, 'Alder Fenwick']]), seat(902, [[78, 'Briar Holt'], [79, 'Newcomer']])],
  guests: [],
  otherPosters: [],
}
const setup: SeatOrderSetup[] = [
  { seatId: 901, player: 'Alder Fenwick', alive: true, actions: '', targetType: 'none', noteAllowed: false, groupName: null, locked: false },
  { seatId: 902, player: 'Newcomer', alive: true, actions: 'view', targetType: 'alive', noteAllowed: true, groupName: null, locked: false },
]

/** The answers a game page needs, seen by `me`, with the summary and edit view changed by `over`. */
function gameApi(me = MOD, over: Partial<GameSummary> = {}, editOver: Partial<GameEdit> = {}): FakeApi {
  const api = fakeApi({ me })
  api.answers[`GET games/${GAME}`] = { ...summary, ...over }
  api.answers[`GET threads/${THREAD}`] = api.answers[`GET games/${GAME}`]
  api.answers[`GET games/${GAME}/seats`] = seats
  api.answers[`GET games/${GAME}/notes`] = []
  api.answers[`GET games/${GAME}/timezones`] = { zones: [], people: [] }
  api.answers[`GET games/${GAME}/edit`] = { ...edit, status: over.status ?? edit.status, ...editOver }
  api.answers['GET role-types'] = [{ id: 1, type: 'Villager' }, { id: 2, type: 'Werewolf' }]
  api.answers[`GET games/${GAME}/orders/setup`] = setup
  for (const write of ['PUT details', 'PUT settings', 'PUT seats', 'PUT seats/901', 'POST close', 'POST seats', 'DELETE seats/901', 'DELETE seats/902/holders/latest']) {
    const [method, path] = write.split(' ')
    api.answers[`${method} games/${GAME}/${path}`] = method === 'POST' && path === 'seats' ? { id: 903, userId: 80 } : { ok: true }
  }
  return api
}

/** Mounts the site (gate, login dialog, real pages) at an address. */
async function mountAt(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, {
    global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives, defaults: { VDataTable: { itemsPerPage: -1 } } })] },
    attachTo: document.body,
  })
  await router.isReady()
  await settle()
  return { wrapper, router }
}
/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 6; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
/** Opens a field editor by its pencil's label. */
async function openEditor(wrapper: VueWrapper, label: string) {
  const pencil = wrapper.find(`button[aria-label="${label}"]`)
  expect(pencil.exists(), `no pencil "${label}"`).toBe(true)
  await pencil.trigger('click')
  await settle()
}
/** Clicks a link (a tool of the Moderator Controls) by its text. */
async function clickLink(text: string) {
  const link = [...document.querySelectorAll('a')].find((a) => a.textContent?.trim() === text)
  expect(link, `no link "${text}"`).toBeDefined()
  link!.click()
  await settle()
}
/** Presses a button (in the page or an open editor) by its text. */
async function press(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === text)
  expect(button, `no button "${text}"`).toBeDefined()
  await button!.trigger('click')
  await settle()
}
/** A text box of an open editor (or the page) by its label. */
function field(wrapper: VueWrapper, label: string) {
  const box = wrapper.findAllComponents({ name: 'VTextField' }).find((c) => c.props('label') === label)
  expect(box, `no field "${label}"`).toBeDefined()
  return box!.find('input')
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)
const asked = (api: FakeApi, path: string) => api.calls.some((c) => c.method === 'GET' && c.path === path)

describe('the moderator tools', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('a player gets no tools, and the page never asks for the edit view', async () => {
    const api = gameApi(PLAYER, { you: { ...editorYou, canEdit: false } })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Lantern Bay')
    expect(wrapper.find('button[aria-label="Change the title"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Moderator Controls')
    expect(asked(api, `games/${GAME}/edit`)).toBe(false)
    expect(asked(api, `games/${GAME}/orders/setup`)).toBe(false)
    wrapper.unmount()
  })

  it('a moderator gets pencils, the Edit column and the Moderator Controls; the title saves alone', async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Moderator Controls')
    expect(wrapper.text()).toContain('Force Vote Tally Post')
    expect(wrapper.find('button[aria-label="Change the moderators"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Change Newcomer\'s seat"]').exists()).toBe(true)
    await openEditor(wrapper, 'Change the title')
    await field(wrapper, 'Title').setValue('Lantern Bay II')
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', `games/${GAME}/details`)[0]?.body).toEqual({ title: 'Lantern Bay II' })
    expect(document.body.textContent).toContain('The title is saved.')
    wrapper.unmount()
  })

  it("the server's refusal shows on the page", async () => {
    const api = gameApi()
    api.answers[`PUT games/${GAME}/details`] = () => json(403, { error: 'not_editor', message: "Only the game's moderators may do that." })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    await openEditor(wrapper, 'Change the title')
    await field(wrapper, 'Title').setValue('Something else')
    await press(wrapper, 'Save')
    expect(document.body.textContent).toContain("Only the game's moderators may do that.")
    wrapper.unmount()
  })

  it('a seat sends only what changed; the latest replacement can be undone', async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    await openEditor(wrapper, "Change Alder Fenwick's seat")
    await field(wrapper, 'Role name').setValue('Seer')
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', `games/${GAME}/seats/901`)[0]?.body).toEqual({ roleName: 'Seer' })

    await openEditor(wrapper, "Change Newcomer's seat")
    await press(wrapper, 'Undo latest replacement')
    expect(sent(api, 'DELETE', `games/${GAME}/seats/902/holders/latest`)).toHaveLength(1)
    wrapper.unmount()
  })

  it('Edit all seats sends one request with only the changed seats', async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    await press(wrapper, 'Edit all seats')
    await wrapper.find('input[aria-label="Briar Holt\'s role name"]').setValue('Werewolf')
    await press(wrapper, 'Save all')
    expect(sent(api, 'PUT', `games/${GAME}/seats`)[0]?.body).toEqual({ seats: [{ seat: 902, roleName: 'Werewolf' }] })
    wrapper.unmount()
  })

  it('a settings tool sends the whole settings object with its one change', async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    await clickLink('Dawn Chat Reset: Off')
    await wrapper.findComponent({ name: 'VSwitch' }).find('input').setValue(true)
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', `games/${GAME}/settings`)[0]?.body).toEqual({ ...edit.settings, dawnChatReset: true })
    wrapper.unmount()
  })

  it('in sign-up: a player can be added by a new BGG name, and removed', async () => {
    const api = gameApi(MOD, { status: 'Sign-up', effectiveStatus: 'Sign-up', number: null, day: 0 })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Remove this game from the Cassandra Database')
    await openEditor(wrapper, 'Change the player list')
    await press(wrapper, 'New to Cassandra')
    await field(wrapper, 'BGG user name').setValue('Fresh Face')
    await press(wrapper, 'Add player')
    expect(sent(api, 'POST', `games/${GAME}/seats`)[0]?.body).toEqual({ name: 'Fresh Face' })

    await openEditor(wrapper, "Change Alder Fenwick's seat")
    await press(wrapper, 'Remove Alder Fenwick from the game')
    await press(wrapper, 'Remove')
    expect(sent(api, 'DELETE', `games/${GAME}/seats/901`)).toHaveLength(1)
    wrapper.unmount()
  })

  it('an admin on a running game gets only Close, and it closes the game', async () => {
    const api = gameApi(ADMIN, { you: { ...editorYou, canEdit: false, canClose: true } })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Moderator Controls')
    expect(wrapper.text()).not.toContain('Randomly Assign Roles')
    expect(asked(api, `games/${GAME}/edit`)).toBe(false)
    await clickLink('Close this abandoned game (admins)')
    await press(wrapper, 'Close game')
    expect(sent(api, 'POST', `games/${GAME}/close`)).toHaveLength(1)
    wrapper.unmount()
  })

  it("an admin on a sign-up game they don't moderate (an automod game) gets only Cancel; staff get nothing", async () => {
    const signUp = { status: 'Sign-up', effectiveStatus: 'Sign-up', number: null, day: 0, you: { ...editorYou, canEdit: false } } as const
    const api = gameApi(ADMIN, signUp)
    api.answers[`POST games/${GAME}/cancel`] = { canceled: true }
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Moderator Controls')
    expect(wrapper.text()).not.toContain('Remove this game from the Cassandra Database')
    expect(asked(api, `games/${GAME}/edit`)).toBe(false)
    await clickLink('Cancel this game')
    await field(wrapper, 'Type CANCEL to confirm').setValue('cancel')
    await press(wrapper, 'Cancel game')
    expect(sent(api, 'POST', `games/${GAME}/cancel`)).toHaveLength(1)
    wrapper.unmount()
    document.body.innerHTML = ''

    gameApi({ ...ADMIN, id: 2, name: 'Staff', level: 2 }, signUp)
    const staff = await mountAt(`/game/${THREAD}`)
    expect(staff.wrapper.text()).not.toContain('Moderator Controls')
    staff.wrapper.unmount()
  })
})

describe('Add a New Game', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** Fills the fields the form needs: name, thread, and "as soon as the game is full". */
  async function fill(wrapper: VueWrapper, thread: number) {
    await wrapper.find('input#gf-title').setValue('Harbor Lights')
    await wrapper.find('input#gf-thread').setValue(String(thread))
    const full = wrapper.findAllComponents({ name: 'VCheckbox' }).find((c) => c.props('label') === 'As soon as the game is full')
    expect(full, 'no "as soon as full" box').toBeDefined()
    await full!.find('input').setValue(true)
    await settle()
  }

  it('a thread refusal shows under the thread box; a made game opens its page', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['POST games'] = () => json(400, { error: 'bad_thread', message: "There's no BGG thread with that number." })
    const { wrapper, router } = await mountAt('/games/new')
    await fill(wrapper, 3500001)
    await press(wrapper, 'Add Game')
    const body = sent(api, 'POST', 'games')[0]?.body
    expect(body).toMatchObject({ title: 'Harbor Lights', threadId: 3500001, startsWhenFull: true })
    expect(wrapper.findComponent({ name: 'VNumberInput' }).text()).toContain("There's no BGG thread with that number.")
    expect(router.currentRoute.value.path).toBe('/games/new')

    api.answers['POST games'] = { id: 777 }
    api.answers['GET threads/3500001'] = { ...summary, id: 777, threadId: 3500001 }
    await press(wrapper, 'Add Game')
    expect(router.currentRoute.value.path).toBe('/game/3500001')
    wrapper.unmount()
  })

  it('with "Physics game" ticked, the made game opens its Physics setup', async () => {
    const api = fakeApi({ me: PLAYER })
    const { wrapper, router } = await mountAt('/games/new')
    const box = wrapper.findAllComponents({ name: 'VCheckbox' }).find((c) => c.props('label') === 'Physics game')
    expect(box?.props('modelValue')).toBe(false)
    await box!.find('input').setValue(true)
    await fill(wrapper, 3500001)
    api.answers['POST games'] = { id: 777 }
    // Where the form goes, without loading the Physics page itself.
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined)
    await press(wrapper, 'Add Game')
    expect(push).toHaveBeenCalledWith('/game/3500001/physics')
    wrapper.unmount()
  })
})

describe('writing to BGG as yourself (Todd, 2026-12-27)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** A text area of an open form by its label. */
  function area(wrapper: VueWrapper, label: string) {
    const box = wrapper.findAllComponents({ name: 'VTextarea' }).find((c) => c.props('label') === label)
    expect(box, `no text area "${label}"`).toBeDefined()
    return box!.find('textarea')
  }
  /** The open form's own Send button (not some other "Send" on the page). */
  async function send(wrapper: VueWrapper) {
    const button = wrapper.findAllComponents({ name: 'VBtn' }).filter((b) => b.text() === 'Send').at(-1)
    expect(button, 'no Send button').toBeDefined()
    await button!.trigger('click')
    await settle()
  }

  it('a moderator GeekMails the players: the list comes from the server, living only when ticked', async () => {
    const api = gameApi()
    api.answers['GET me/bgg-password'] = { saved: false }
    api.answers[`GET games/${GAME}/geekmail/recipients?alive=0`] = { names: ['Alder Fenwick', 'Briar Holt', 'Newcomer'] }
    api.answers[`GET games/${GAME}/geekmail/recipients?alive=1`] = { names: ['Alder Fenwick', 'Newcomer'] }
    api.answers[`POST games/${GAME}/geekmail`] = { sentTo: 2 }
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    await clickLink('GeekMail players')
    expect(document.body.textContent).toContain('Alder Fenwick, Briar Holt, Newcomer')
    const alive = wrapper.findAllComponents({ name: 'VCheckbox' }).find((c) => c.props('label') === 'Only living players')
    await alive!.find('input').setValue(true)
    await settle()
    expect(document.body.textContent).toContain('Alder Fenwick, Newcomer')
    await field(wrapper, 'Subject').setValue('Day 2')
    await area(wrapper, 'Message').setValue('Votes are in.')
    await field(wrapper, 'BGG password').setValue('pw')
    await send(wrapper)
    expect(sent(api, 'POST', `games/${GAME}/geekmail`)[0]?.body).toEqual({
      subject: 'Day 2', message: 'Votes are in.', aliveOnly: true, bggPassword: 'pw', remember: false,
    })
    expect(document.body.textContent).toContain('Your GeekMail went to 2 people on BGG.')
    wrapper.unmount()
  })

  it("BGG's refusal shows in the form, which stays open with what you wrote", async () => {
    const api = gameApi()
    api.answers['GET me/bgg-password'] = { saved: false }
    api.answers[`GET games/${GAME}/geekmail/recipients?alive=0`] = { names: ['Alder Fenwick'] }
    api.answers[`POST games/${GAME}/geekmail`] = () => json(400, { error: 'bgg_login', message: "BGG didn't accept that password, so nothing was sent." })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    await clickLink('GeekMail players')
    await field(wrapper, 'Subject').setValue('Day 2')
    await area(wrapper, 'Message').setValue('Votes are in.')
    await field(wrapper, 'BGG password').setValue('wrong')
    await send(wrapper)
    expect(document.body.textContent).toContain("BGG didn't accept that password, so nothing was sent.")
    expect((area(wrapper, 'Message').element as HTMLTextAreaElement).value).toBe('Votes are in.')
    wrapper.unmount()
  })

  it('a player signed up posts in the sign-up thread with the password saved in the browser', async () => {
    const api = gameApi(PLAYER, { status: 'Sign-up', you: { ...editorYou, canEdit: false, hasSeat: true } })
    api.answers['GET me/bgg-password'] = { saved: true }
    api.answers[`POST games/${GAME}/signup/post`] = { ok: true }
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).not.toContain('GeekMail players')
    await clickLink('Post in the sign-up thread')
    expect((area(wrapper, 'Your reply in the thread').element as HTMLTextAreaElement).value).toBe('I just signed up on Cassandra.')
    await send(wrapper)
    expect(sent(api, 'POST', `games/${GAME}/signup/post`)[0]?.body).toEqual({ message: 'I just signed up on Cassandra.', remember: false })
    expect(document.body.textContent).toContain('Your reply is posted in the sign-up thread.')
    wrapper.unmount()
  })
})
