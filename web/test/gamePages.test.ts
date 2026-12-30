// The game pages on the API (step 7.2): the game page, the tally both ways, the vote
// log and posts by player. Each finds its game from the thread number in the address,
// draws the server's answer, and shows the server's message when a load fails. Real
// routes, the page gate and the fake API (fakeApi.ts).
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import type { GameSeat, GameSeats, GameSummary, GameTally, GameVotes } from 'cassy-shared/api'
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
import { fakeApi, PLAYER, type FakeApi } from './fakeApi'

const THREAD = 3400501
const GAME = 501
const you = { canEdit: false, canClose: false, isParticipant: true, isCurrentPlayer: true, canUseChat: true, hasSeat: true, needToConfirm: false, canNote: true }
const summary: GameSummary = {
  id: GAME, number: 1714, title: 'Whispering Pines', status: 'In Progress', effectiveStatus: 'In Progress', parent: null,
  threadId: THREAD, phase: 'day', day: 2, startDate: '2026-12-01T00:00:00.000Z', endDate: null, calendarEnd: null,
  startsWhenFull: false, speed: 'Standard', dusk: '18:00', dawn: '18:30', dayMinutes: null, nightMinutes: null, gameDays: null,
  maxPlayers: null, complex: 'Medium', description: null, winner: null, autoVt: 'lhv', voteByAlias: false, aliases: 'None',
  automodId: null, seats: { total: 2, alive: 2 }, posts: 40, nextScan: null, lastCollected: null, lastArticle: null,
  chatRooms: 0, moderators: [{ id: 40, name: 'Hollowmere', posts: 5 }], subthreads: [], wolfys: [], you,
}
function seat(seatId: number, holderId: number, name: string, mine = false): GameSeat {
  return {
    seatId, holders: [{ id: holderId, name, holderNumber: 1, period: null, number: null, posts: 10 }], mine, alias: null, aliasColor: null,
    roleName: null, roleType: null, side: null, resultOverride: null, automodRoleId: null, modComment: null, myComment: null,
    deathPhase: 'Alive', deathDay: null, needReplace: false, needToConfirm: false, lastPostAt: null, missing: false,
  }
}
const seats: GameSeats = { seats: [seat(901, PLAYER.id, PLAYER.name, true), seat(902, 77, 'Alder Fenwick')], guests: [], otherPosters: [{ id: 88, name: 'Bystander', posts: 1 }] }

/** Sets up the answers every game page needs. */
function gameApi(over: Partial<GameSummary> = {}): FakeApi {
  const api = fakeApi({ me: PLAYER })
  api.answers[`GET games/${GAME}`] = { ...summary, ...over }
  api.answers[`GET threads/${THREAD}`] = api.answers[`GET games/${GAME}`]
  api.answers[`GET games/${GAME}/seats`] = seats
  api.answers[`GET games/${GAME}/notes`] = [{ seatId: 902, note: 'quiet on day 1', updatedAt: '2026-12-02T00:00:00.000Z' }]
  api.answers[`GET games/${GAME}/timezones`] = { zones: [], people: [] }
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

const asked = (api: FakeApi, path: string) => api.calls.some((c) => c.path === path && c.method === 'GET')

describe('the game pages', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('game page: found by its thread, the players listed, your notes shown while you hold a seat', async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    const text = wrapper.text()
    expect(text).toContain('Whispering Pines')
    expect(text).toContain('Alder Fenwick')
    expect(text).toContain('Notes')
    expect(text).toContain('quiet on day 1')
    expect(asked(api, `games/${GAME}/notes`)).toBe(true)
    wrapper.unmount()
  })

  it('game page: a moderator or guest without a seat gets the notes column too (canNote)', async () => {
    gameApi({ you: { ...you, hasSeat: false, isCurrentPlayer: false, canNote: true } })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Notes')
    expect(wrapper.text()).toContain('quiet on day 1')
    wrapper.unmount()
  })

  it('game page: the thread answer brings the summary, so the summary is not asked for again', async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Whispering Pines')
    expect(asked(api, `threads/${THREAD}`)).toBe(true)
    expect(asked(api, `games/${GAME}`)).toBe(false)
    wrapper.unmount()
  })

  it('game page: no notes column for someone who may not keep notes', async () => {
    gameApi({ you: { ...you, hasSeat: false, isCurrentPlayer: false, isParticipant: false, canNote: false } })
    const { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('Alder Fenwick')
    expect(wrapper.text()).not.toContain('quiet on day 1')
    wrapper.unmount()
  })

  it('game page: the status shows the phase and day once started, plain Sign-up before', async () => {
    gameApi()
    let { wrapper } = await mountAt(`/game/${THREAD}`)
    expect(wrapper.text()).toContain('In Progress - day 2')
    wrapper.unmount()
    gameApi({ status: 'Sign-up', effectiveStatus: 'Sign-up', phase: 'night', day: 0 })
    ;({ wrapper } = await mountAt(`/game/${THREAD}`))
    expect(wrapper.text()).toContain('Sign-up')
    expect(wrapper.text()).not.toContain('night 0')
    wrapper.unmount()
  })

  it('game page: the sign-up box always says something, full or not', async () => {
    const signup = { status: 'Sign-up', effectiveStatus: 'Sign-up', phase: 'night', day: 0 } as const
    const outsider = { ...you, hasSeat: false, isCurrentPlayer: false, isParticipant: false, canNote: false }
    const box = async (over: Partial<GameSummary>) => {
      gameApi({ ...signup, ...over })
      const { wrapper } = await mountAt(`/game/${THREAD}`)
      const text = wrapper.text()
      wrapper.unmount()
      return text
    }
    expect(await box({ maxPlayers: 2 })).toContain("You're signed up for this game.")
    expect(await box({ maxPlayers: 2, you: outsider })).toContain('This game is full.')
    expect(await box({ maxPlayers: 3, you: outsider })).toContain('Sign Me UP!!!')
  })

  it("an unknown thread shows the server's message", async () => {
    fakeApi({ me: PLAYER })
    const { wrapper } = await mountAt('/game/999')
    expect(wrapper.text()).toContain('Not found.')
    wrapper.unmount()
  })

  it('tally by votee: counts, votes taken back struck through, nightfall marked, who is not voting', async () => {
    const api = gameApi()
    const tally: GameTally = {
      by: 'votee', tieBreak: 'lhv',
      days: [{
        day: 2,
        lines: [{
          id: null, isPlayer: true, name: 'Wolf 3', count: 2,
          votes: [
            { id: null, isPlayer: true, name: 'Wolf 1', voteNumber: 1, unvoted: true, nightfall: false },
            { id: null, isPlayer: true, name: 'Wolf 2', voteNumber: 2, unvoted: false, nightfall: true },
          ],
        }],
        notVoting: [{ id: null, name: 'Wolf 4' }],
      }],
    }
    api.answers[`GET games/${GAME}/tally?by=votee`] = tally
    const { wrapper } = await mountAt(`/game/${THREAD}/tally`)
    expect(wrapper.text()).toContain('Vote Tally for Whispering Pines')
    expect(wrapper.text()).toContain('Longest Held Vote')
    expect(wrapper.find('s').text()).toContain('Wolf 1(1)')
    expect(wrapper.text()).toContain('Wolf 2*(2)')
    expect(wrapper.text()).toContain('Not voting: Wolf 4')
    wrapper.unmount()
  })

  it('tally by voter: whom each voter votes for now', async () => {
    const api = gameApi()
    api.answers[`GET games/${GAME}/tally?by=voter`] = {
      by: 'voter', tieBreak: 'lhlv',
      days: [{
        day: 1,
        lines: [{
          id: 77, isPlayer: true, name: 'Alder Fenwick', count: 2,
          votes: [
            { id: 3, isPlayer: true, name: 'Player One', voteNumber: 1, unvoted: true, nightfall: false },
            { id: null, isPlayer: false, name: 'nightfall', voteNumber: 3, unvoted: false, nightfall: false },
          ],
        }],
        notVoting: [],
      }],
    } satisfies GameTally
    const { wrapper } = await mountAt(`/game/${THREAD}/tally?by=voter`)
    const row = wrapper.findAll('tbody tr').find((r) => r.text().includes('Alder Fenwick'))!
    expect(row.text()).toContain('nightfall')
    expect(wrapper.text()).toContain('Longest Held Last Vote')
    expect(wrapper.text()).toContain('Not voting: nobody')
    wrapper.unmount()
  })

  it('vote log: invalid votes marked, one voter picked through ?player=', async () => {
    const api = gameApi()
    const vote = (id: number, voter: string, votee: string | null, valid = true) => ({
      id, type: 'vote' as const, valid, edited: false, voter: { id: null, name: voter }, votee: votee ? { id: null, name: votee } : null,
      misc: null, postedAt: '2026-12-02T01:00:00.000Z', articleId: 1000 + id,
    })
    api.answers[`GET games/${GAME}/votes`] = {
      days: [{ day: 1, votes: [vote(1, 'Alder Fenwick', 'Player One'), vote(2, 'Player One', 'Nobody Here', false)], notVoting: [] }],
    } satisfies GameVotes
    const { wrapper, router } = await mountAt(`/game/${THREAD}/votes`)
    expect(wrapper.text()).toContain('Votes from Whispering Pines')
    expect(wrapper.findAll('tr.invalid')).toHaveLength(1)
    expect(wrapper.find('a[href="https://boardgamegeek.com/article/1001#1001"]').exists()).toBe(true)
    await router.replace({ query: { player: 'Alder Fenwick' } })
    await settle()
    expect(wrapper.text()).not.toContain('Nobody Here')
    wrapper.unmount()
  })

  it("posts by a player: the name in the address becomes their id, and their posts show", async () => {
    // happy-dom never reports an element on screen: this stand-in says the list's end is visible.
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe(target: Element) {
        setTimeout(() => this.cb([{ isIntersecting: true, intersectionRatio: 1, target } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver))
      }
      unobserve() {}
      disconnect() {}
    })
    const api = gameApi()
    api.answers[`GET games/${GAME}/posts?who=77&limit=50`] = {
      posts: [{ articleId: 5001, author: { id: 77, name: 'Alder Fenwick' }, postedAt: '2026-12-02T01:00:00.000Z', html: '<p>I vote Wolf 3</p>', edits: 0, pregame: false }],
      next: null,
    }
    const { wrapper } = await mountAt(`/game/${THREAD}/alder%20fenwick`)
    expect(wrapper.text()).toContain('Cassandra Files for alder fenwick in "Whispering Pines"')
    expect(wrapper.text()).toContain('I vote Wolf 3')
    expect(api.calls.some((c) => c.path === `games/${GAME}/posts?who=77&limit=50`)).toBe(true)
    wrapper.unmount()
  })

  it("posts by a guest: guests are looked up too, so their posts show", async () => {
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe(target: Element) {
        setTimeout(() => this.cb([{ isIntersecting: true, intersectionRatio: 1, target } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver))
      }
      unobserve() {}
      disconnect() {}
    })
    const api = gameApi()
    api.answers[`GET games/${GAME}/seats`] = { ...seats, guests: [{ id: 99, name: 'Mentor Mae', posts: 1 }] } satisfies GameSeats
    api.answers[`GET games/${GAME}/posts?who=99&limit=50`] = {
      posts: [{ articleId: 5002, author: { id: 99, name: 'Mentor Mae' }, postedAt: '2026-12-02T02:00:00.000Z', html: '<p>Good luck all</p>', edits: 0, pregame: false }],
      next: null,
    }
    const { wrapper } = await mountAt(`/game/${THREAD}/Mentor%20Mae`)
    expect(wrapper.text()).toContain('Good luck all')
    expect(wrapper.text()).not.toContain("isn't a player")
    wrapper.unmount()
  })

  it("posts by a name not in the game say so, and ask for no posts", async () => {
    const api = gameApi()
    const { wrapper } = await mountAt(`/game/${THREAD}/Stranger`)
    expect(wrapper.text()).toContain("Stranger isn't a player, moderator, guest or poster in this game.")
    expect(api.calls.some((c) => c.path.startsWith(`games/${GAME}/posts`))).toBe(false)
    wrapper.unmount()
  })

  it('VoteViewer: opens at the vote in the link, steps forward, and the address follows the tags', async () => {
    const api = gameApi()
    const vote = (id: number, voter: string, votee: string) => ({
      id, type: 'vote' as const, valid: true, edited: false, voter: { id: null, name: voter }, votee: { id: null, name: votee },
      misc: null, postedAt: '2026-12-02T01:00:00.000Z', articleId: 2000 + id,
    })
    api.answers[`GET games/${GAME}/votes`] = {
      days: [{ day: 1, votes: [vote(1, 'Alder', 'Birch'), vote(2, 'Cedar', 'Alder')], notVoting: [{ id: null, name: 'Dogwood' }] }],
    } satisfies GameVotes
    const { wrapper, router } = await mountAt(`/game/${THREAD}/voteviewer?d=1&v=1`)
    const tally = () => wrapper.findAll('.tally')[0]!.text()
    expect(tally()).toContain('Player (4/4) - # - Voted by')
    expect(tally()).toContain('Birch - 1 - Alder(1)')
    expect(tally()).not.toContain('Cedar(2)')
    expect(tally()).toContain('Not voting: Birch, Cedar, Dogwood')

    await wrapper.get('button[aria-label="Next vote"]').trigger('click')
    await settle()
    expect(tally()).toContain('Alder - 1 - Cedar(2)')
    expect(router.currentRoute.value.query).toMatchObject({ d: '1', v: '2' })

    // Tag Birch as Evil: the tally colors the name and the link carries the tag.
    await wrapper.get('select[aria-label="Players"]').setValue(['Birch'])
    await wrapper.findAll('button').find((b) => b.text() === 'Evil')!.trigger('click')
    await settle()
    expect(wrapper.find('.tally .evil').text()).toBe('Birch')
    expect(router.currentRoute.value.query.a).toBe('IA') // Alder 0, Birch 2, Cedar 0, Dogwood 0: 00 10 00 00, padded to 001000 000000
    wrapper.unmount()
  })
})
