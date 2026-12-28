// The player pages on the API (step 7.3): stats, games played and moderated (with your
// comment editors), played-with, the profile and its editors, and Change Password. Each
// finds the player from the name in the address once, draws the server's answer, and
// shows the server's message when something is refused. Real routes, the page gate and
// the fake API (fakeApi.ts).
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { GameModerated, GamePlayed, GamesPlayed, PlayerSummary, Profile, ResultCounts } from 'cassy-shared/api'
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

/** Another player, whose pages Player One looks at. */
const OTHER = { id: 77, name: 'Alder Fenwick' }

const listGame = (id: number, title: string, over: Partial<PlayerSummary['lists']['signedUp'][number]> = {}) => ({
  id, number: id, threadId: 3_400_000 + id, title, complex: 'Medium' as const, startsWhenFull: false, startDate: null, moderators: [], posts: 3, ...over,
})
function summaryOf(who: { id: number; name: string }): PlayerSummary {
  return {
    ...who,
    played: { games: 42, rank: 7 },
    moderated: { games: 3, rank: null },
    playedWith: 18,
    lists: {
      signedUp: [listGame(601, 'Lantern Hill', { number: null, startsWhenFull: true })],
      playing: [],
      lastPlayed: [listGame(590, 'Whispering Pines')],
      moderating: [],
      willModerate: [],
      lastModerated: [],
    },
    wolfys: [],
    wotw: [{ num: 12, startDate: '2026-03-02', threadId: 999_001 }],
  }
}
const counts = (Won: number, Lost: number): ResultCounts => ({ Won, Lost, Other: 0, Unknown: 0, decided: Won + Lost })
function played(game: Partial<GamePlayed['game']>, over: Partial<GamePlayed> = {}): GamePlayed {
  return {
    game: { id: 590, number: 590, title: 'Whispering Pines', threadId: 3_400_590, status: 'Finished', ...game },
    seatId: 9001, holderNumber: 1, holders: [{ id: PLAYER.id, name: PLAYER.name, holderNumber: 1, period: null, number: null }],
    posts: 12, visible: true, result: 'Won', roleName: 'Seer', roleType: 'Seer', side: 'Good', death: { phase: 'Alive', day: null },
    comment: null, ...over,
  }
}
function profileOf(who: { id: number; name: string }, over: Partial<Profile> = {}): Profile {
  const empty = {
    avatar: null, realName: null, email: null, twitter: null, nameOrigin: null, age: null, birthday: null, gender: null, location: null,
    timeZone: null, mbti: null, freeHours: null, job: null, family: null, religion: null, maxMessages: null, comments: null, chatColor: null,
  }
  return { ...who, hasProfile: true, ...empty, wotw: [], mine: false, ...over }
}

/** The fake API with both players findable by name. */
function playerApi(me = PLAYER): FakeApi {
  const api = fakeApi({ me })
  for (const p of [PLAYER, OTHER]) api.answers[`GET players/by-name/${encodeURIComponent(p.name)}`] = { id: p.id, name: p.name }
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
/** Presses a button (in the page or an open editor) by its text. */
async function press(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === text)
  expect(button, `no button "${text}"`).toBeDefined()
  await button!.trigger('click')
  await settle()
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)

describe('the player pages', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it("stats: found by name once, totals and lists drawn, My Stuff only on your own page", async () => {
    const api = playerApi()
    api.answers[`GET players/${OTHER.id}`] = summaryOf(OTHER)
    api.answers[`GET players/${PLAYER.id}`] = summaryOf(PLAYER)
    const { wrapper, router } = await mountAt('/player/Alder%20Fenwick')
    const text = wrapper.text()
    expect(text).toContain('Player Stats for Alder Fenwick')
    expect(text).toContain('42')
    expect(text).toContain('When Full')
    expect(text).toContain('Whispering Pines')
    expect(wrapper.find('a[href="/player/Alder%20Fenwick/with"]').text()).toBe('18')
    expect(text).not.toContain('My Stuff')
    await router.push('/player/Player%20One')
    await settle()
    expect(wrapper.text()).toContain('My Stuff')
    expect(sent(api, 'GET', `players/by-name/${encodeURIComponent(OTHER.name)}`)).toHaveLength(1)
    wrapper.unmount()
  })

  it("an unknown name shows the server's message", async () => {
    playerApi()
    const { wrapper } = await mountAt('/player/Nobody')
    expect(wrapper.text()).toContain('Not found.')
    wrapper.unmount()
  })

  it('games played: results by team, hidden roles while running, a pencil on your own games past sign-up only', async () => {
    const api = playerApi()
    const mine: GamesPlayed = {
      player: PLAYER,
      results: { all: counts(3, 1), Good: counts(2, 1), Evil: counts(1, 0), Other: counts(0, 0) },
      games: [
        played({}, { comment: 'What a <a href="https://example.com">game</a>' }),
        played({ id: 600, number: 600, title: 'Silent Hollow', status: 'In Progress' }, { seatId: 9002, visible: false, result: null, roleName: null }),
        played({ id: 601, number: 601, title: 'Lantern Hill', status: 'Sign-up' }, { seatId: 9003, visible: false, result: null, roleName: null }),
      ],
    }
    api.answers[`GET players/${PLAYER.id}/games-played`] = mine
    api.answers[`PUT games/590/comment`] = { seatId: 9001 }
    const { wrapper } = await mountAt('/player/Player%20One/games-played')
    const text = wrapper.text()
    expect(text).toContain('Games Played Stats for Player One')
    expect(text).toContain('3 (75%)')
    expect(text).toContain('Game In Progress')
    expect(wrapper.find('a[href="https://example.com"]').text()).toBe('game')
    expect(wrapper.find('button[aria-label="Change your comment on Silent Hollow"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Change your comment on Lantern Hill"]').exists()).toBe(false)

    await openEditor(wrapper, 'Change your comment on Whispering Pines')
    await wrapper.findComponent({ name: 'VTextarea' }).find('textarea').setValue('Great fun')
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', 'games/590/comment').map((c) => c.body)).toEqual([{ seat: 9001, text: 'Great fun' }])
    expect(document.body.textContent).toContain('Your comment on Whispering Pines is saved.')
    wrapper.unmount()
  })

  it("games played: no pencils on someone else's page", async () => {
    const api = playerApi()
    api.answers[`GET players/${OTHER.id}/games-played`] = {
      player: OTHER, results: { all: counts(1, 0), Good: counts(1, 0), Evil: counts(0, 0), Other: counts(0, 0) }, games: [played({})],
    } satisfies GamesPlayed
    const { wrapper } = await mountAt('/player/Alder%20Fenwick/games-played')
    expect(wrapper.text()).toContain('Whispering Pines')
    expect(wrapper.find('button[aria-label^="Change your comment"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it("games moderated: your comment saved, the server's refusal shown", async () => {
    const api = playerApi()
    const game: GameModerated = { id: 590, number: 590, title: 'Whispering Pines', threadId: 3_400_590, status: 'Finished', comment: null, posts: 30 }
    api.answers[`GET players/${PLAYER.id}/games-moderated`] = [game]
    api.answers[`PUT games/590/moderator-comment`] = () => json(400, { error: 'bad_request', message: 'Comments are at most 2,000 characters.' })
    const { wrapper } = await mountAt('/player/Player%20One/games-modded')
    expect(wrapper.text()).toContain('Moderator Stats for Player One')
    await openEditor(wrapper, 'Change your comment on Whispering Pines')
    await wrapper.findComponent({ name: 'VTextarea' }).find('textarea').setValue('Ran smoothly')
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', 'games/590/moderator-comment').map((c) => c.body)).toEqual([{ text: 'Ran smoothly' }])
    expect(document.body.textContent).toContain('Comments are at most 2,000 characters.')
    wrapper.unmount()
  })

  it('played with: everyone, then the games two players shared', async () => {
    const api = playerApi()
    api.answers[`GET players/${PLAYER.id}/played-with`] = [{ id: OTHER.id, name: OTHER.name, games: 4 }]
    api.answers[`GET players/${PLAYER.id}/played-with?with=${OTHER.id}`] = [{ id: 590, number: 590, title: 'Whispering Pines', threadId: 3_400_590 }]
    const { wrapper, router } = await mountAt('/player/Player%20One/with')
    expect(wrapper.text()).toContain('Player One has played with...')
    expect(wrapper.find('a[href="/player/Player%20One/with/Alder%20Fenwick"]').text()).toBe('4')
    await router.push('/player/Player%20One/with/Alder%20Fenwick')
    await settle()
    expect(wrapper.text()).toContain('Alder Fenwick in 1 game')
    expect(wrapper.text()).toContain('Whispering Pines')
    wrapper.unmount()
  })

  it("profile, someone else's: only the filled rows, age not birthday, no pencils, no GeekMail link yet", async () => {
    const api = playerApi()
    api.answers[`GET players/${OTHER.id}/profile`] = profileOf(OTHER, { location: 'Lisbon', age: 41, gender: 'F' })
    const { wrapper } = await mountAt('/profile/Alder%20Fenwick')
    const text = wrapper.text()
    expect(text).toContain('Profile for Alder Fenwick')
    expect(text).toContain('Lisbon')
    expect(text).toContain('Age')
    expect(text).toContain('41')
    expect(text).not.toContain('Real Life Name')
    expect(text).not.toContain('Send GeekMail')
    expect(wrapper.find('button[aria-label^="Change your"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('profile, your own: every row has a pencil; a save sends the whole profile with the one change', async () => {
    const api = playerApi()
    api.answers[`GET players/${PLAYER.id}/profile`] = profileOf(PLAYER, { mine: true, location: 'Lisbon', maxMessages: 0 })
    api.answers['GET timezones'] = { zones: [{ zone: 'A', gmt: 0, description: 'London' }], people: [] }
    api.answers['PUT me/profile'] = profileOf(PLAYER, { mine: true, location: 'Lisbon', job: 'Baker', maxMessages: 0 })
    const { wrapper } = await mountAt('/profile/Player%20One')
    expect(wrapper.text()).toContain('Real Life Name')
    await openEditor(wrapper, 'Change your job')
    await wrapper.findComponent({ name: 'VTextarea' }).find('textarea').setValue('Baker')
    await press(wrapper, 'Save')
    const [put] = sent(api, 'PUT', 'me/profile')
    expect(put?.body).toMatchObject({ job: 'Baker', location: 'Lisbon', maxMessages: 0, realName: null, timeZone: null })
    expect(document.body.textContent).toContain('Your job is saved.')
    wrapper.unmount()
  })

  it('profile, your own: refreshing the avatar shows what BGG said', async () => {
    const api = playerApi()
    api.answers[`GET players/${PLAYER.id}/profile`] = profileOf(PLAYER, { mine: true })
    api.answers['GET timezones'] = { zones: [], people: [] }
    api.answers['POST me/avatar/refresh'] = { status: 'unchanged', avatar: null, message: 'Your avatar already matches BGG.' }
    const { wrapper } = await mountAt('/profile/Player%20One')
    await openEditor(wrapper, 'Change your avatar')
    await press(wrapper, 'Refresh from BGG')
    expect(document.body.textContent).toContain('Your avatar already matches BGG.')
    wrapper.unmount()
  })
})

describe('Change Password', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** Fills the form's three fields. */
  async function fill(wrapper: VueWrapper, current: string, next: string, again = next) {
    const inputs = wrapper.findAll('input[type="password"]')
    await inputs[0]!.setValue(current)
    await inputs[1]!.setValue(next)
    await inputs[2]!.setValue(again)
  }

  it('needs 12 characters before it can be sent; then changes it', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['PUT me/password'] = { ok: true }
    const { wrapper } = await mountAt('/password')
    await fill(wrapper, 'old one', 'eleven char')
    const submit = () => wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === 'Change Password')!
    expect(submit().attributes('disabled')).toBeDefined()
    await fill(wrapper, 'old one', 'twelve chars')
    expect(submit().attributes('disabled')).toBeUndefined()
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(sent(api, 'PUT', 'me/password').map((c) => c.body)).toEqual([{ current: 'old one', new: 'twelve chars' }])
    expect(wrapper.text()).toContain('Your password was changed.')
    wrapper.unmount()
  })

  it("shows the server's refusal on the field it's about", async () => {
    const api = fakeApi({ me: PLAYER })
    let answer = json(403, { error: 'wrong_password', message: 'Your current password is wrong, please try again.' })
    api.answers['PUT me/password'] = () => answer
    const { wrapper } = await mountAt('/password')
    await fill(wrapper, 'not it', 'correct horse wolf moon')
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('Your current password is wrong')
    answer = json(400, { error: 'bad_password', message: 'That password has appeared in a data breach elsewhere.' })
    await fill(wrapper, 'old one', 'correct horse wolf moon')
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('appeared in a data breach elsewhere')
    expect(wrapper.text()).not.toContain('Your password was changed.')
    wrapper.unmount()
  })

  it('asks you to change a password the last login found breached', async () => {
    fakeApi({ me: { ...PLAYER, passwordBreached: true } })
    const { wrapper } = await mountAt('/password')
    expect(wrapper.text()).toContain('has appeared in a data breach elsewhere or is a very common one')
    wrapper.unmount()
  })
})
