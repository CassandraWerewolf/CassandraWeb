// The three list screens (Games, Chat, Sign-ups) in each state: loading, loaded,
// empty, refused (a server error: Try again), and logged out. They run their real
// stores against the mock server (src/mock/server.ts), the same fake data as
// `npm run dev` (test/mountApp.ts), with fetch held back for "loading".
import { afterEach, describe, expect, it } from 'vitest'
import * as db from '@/mock/data'
import ChatListView from '@/views/ChatListView.vue'
import HomeView from '@/views/HomeView.vue'
import SignupsView from '@/views/SignupsView.vue'
import { cleanUp, MOCK_KEYS, mountApp, settle } from './mountApp'

const show = mountApp
afterEach(cleanUp)

/**
 * Runs `fn` with a fake data list emptied, then puts it back.
 *
 * @param list - one of the mock's lists
 * @param fn - the test
 */
async function without<T>(list: T[], fn: () => Promise<void>) {
  const kept = list.splice(0)
  try {
    await fn()
  } finally {
    list.push(...kept)
  }
}

describe.each([
  { name: 'Games', view: HomeView, error: 'The village is out of reach', path: 'games/mine' },
  { name: 'Chat', view: ChatListView, error: 'Your rooms are out of reach', path: 'chat/rooms' },
  { name: 'Sign-ups', view: SignupsView, error: "Cassandra couldn't load this", path: 'signups' },
])('$name', ({ view, error, path }) => {
  it('shows placeholders while loading', async () => {
    const s = await show(view, { hang: true })
    expect(s.skeletons()).toBeGreaterThan(0)
    expect(s.text()).not.toContain('Try again')
  })

  it('refused: says so, and Try again loads it', async () => {
    sessionStorage.setItem(MOCK_KEYS.broken, '1')
    const s = await show(view)
    expect(s.text()).toContain(error)
    expect(s.text()).toContain('Something went wrong on the server')
    expect(s.skeletons()).toBe(0)
    sessionStorage.removeItem(MOCK_KEYS.broken)
    await s.wrapper.find('.load-error button').trigger('click')
    await settle()
    expect(s.text()).not.toContain('Try again')
    expect(s.asked().filter((p) => p === path)).toHaveLength(2)
  })

  it('logged out: asks for nothing but who you are (App.vue shows the login screen)', async () => {
    const s = await show(view, { loggedIn: false })
    expect(s.asked()).toEqual(['me'])
    expect(s.text()).not.toContain('Try again')
  })
})

describe('Games', () => {
  it('shows your games with the hero card, and the sign-up strip', async () => {
    const s = await show(HomeView)
    expect(s.skeletons()).toBe(0)
    expect(s.text()).toContain(db.games[0]!.title)
    expect(s.text()).toContain('Open for sign-up')
  })

  it('no games: says so, with how many are open for sign-up', async () => {
    await without(db.games, async () => {
      const s = await show(HomeView)
      expect(s.text()).toMatch(/No games in play\. \d+ open for sign-up/)
    })
  })
})

describe('Chat', () => {
  it('groups your rooms by game', async () => {
    const s = await show(ChatListView)
    expect(s.wrapper.findAll('a.room').length).toBeGreaterThan(0)
  })

  it('no rooms: says rooms appear when a moderator adds you', async () => {
    await without(db.chatRooms, async () => {
      const s = await show(ChatListView)
      expect(s.text()).toContain('No chat rooms yet')
    })
  })
})

describe('Sign-ups', () => {
  it('lists the games looking for players', async () => {
    const s = await show(SignupsView)
    expect(s.text()).toMatch(/\d+ games? (is|are) looking for players/)
  })

  it('none match: offers to reset the filters', async () => {
    await without(db.signups, async () => {
      const s = await show(SignupsView)
      expect(s.text()).toContain('No games match')
      expect(s.text()).toContain('Reset filters')
    })
  })
})
