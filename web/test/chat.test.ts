// The game chat and chat setup pages (step 7.5) on the fake API (fakeApi.ts): the room
// in the address opens with its "New messages" line and is marked read; a post goes out
// with a client id; a room you can't post in says why; the tabs by who you are (search
// for moderators, Moderator Controls and its post to every room); and the setup page's
// explicit lock values, room deletion and the server's refusal shown word for word.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import type { ChatMessage, ChatRoom, ChatSetup, GameSummary, OrderForm } from 'cassy-shared/api'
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

const THREAD = 3500701
const GAME = 701
const ROOM = 801
const playerYou = { canEdit: false, canClose: false, isParticipant: true, isCurrentPlayer: true, canUseChat: true, hasSeat: true, needToConfirm: false, canNote: true }
const summary: GameSummary = {
  id: GAME, number: 1730, title: 'Moonlit Hollow', status: 'In Progress', effectiveStatus: 'In Progress', parent: null,
  threadId: THREAD, phase: 'night', day: 2, startDate: '2026-12-01T00:00:00.000Z', endDate: null, calendarEnd: null,
  startsWhenFull: false, speed: 'Standard', dusk: '16:00', dawn: '17:00', dayMinutes: null, nightMinutes: null, gameDays: null,
  maxPlayers: 12, complex: 'Medium', description: null, winner: null, autoVt: 'No', voteByAlias: false, aliases: 'None',
  automodId: null, seats: { total: 2, alive: 2 }, posts: 40, nextScan: null, lastCollected: null, lastArticle: null,
  chatRooms: 1, moderators: [{ id: 40, name: 'Moonbeam', posts: 5 }], subthreads: [], wolfys: [], you: playerYou,
}

/**
 * A chat line as the API sends it.
 * @param id - its id
 * @param text - its cleaned text
 * @returns the message
 */
const line = (id: number, text: string): ChatMessage => ({
  id, postTime: `2026-12-24T20:${String(id % 60).padStart(2, '0')}:00Z`, message: text, sender: 'player', authorName: 'Wolf 1',
  authorColor: '#336699', avatar: null, hidden: false, editedAt: null, versionsAvailable: false, replyTo: null, replyCount: 0,
  lastReplyAt: null, reactions: [], mentionsMe: false,
})
const room: ChatRoom = {
  roomId: ROOM, gameId: GAME, gameTitle: 'Moonlit Hollow', roomName: 'Wolves', member: true, readsFrom: null, readsUntil: null,
  myAlias: 'Wolf 2', hidden: false, masked: false, cannotPostReason: null, postLimit: { scope: 'you', max: 10, remaining: 7 },
  lastReadId: 11, unreadCount: 1, threadUnreadCount: 0, lastMessageId: 12, lastMessageAt: '2026-12-24T20:12:00Z', lastMessage: null,
}

/**
 * The answers the chat page needs, for a player unless `over` changes the summary.
 * @param over - summary fields to change (you, status)
 * @param roomOver - room fields to change (cannotPostReason)
 * @returns the fake API
 */
function chatApi(over: Partial<GameSummary> = {}, roomOver: Partial<ChatRoom> = {}): FakeApi {
  const api = fakeApi({ me: PLAYER })
  const r = { ...room, ...roomOver }
  api.answers[`GET games/${GAME}`] = { ...summary, ...over }
  api.answers[`GET threads/${THREAD}`] = api.answers[`GET games/${GAME}`]
  api.answers[`GET games/${GAME}/chat/rooms`] = [{ id: ROOM, name: 'Wolves', member: true, messages: null, lastMessageAt: null }]
  api.answers['GET chat/rooms'] = [r]
  api.answers[`GET chat/rooms/${ROOM}`] = { room: r, members: [{ name: 'Wolf 1', color: '#336699', mine: false, replacing: null }, { name: 'Wolf 2', color: '#1f4fbf', mine: true, replacing: null }] }
  api.answers[`GET chat/rooms/${ROOM}/phases`] = []
  api.answers[`GET chat/rooms/${ROOM}/messages?limit=100`] = [line(11, 'Who do we take tonight?'), line(12, 'Rowan, I think.')]
  api.answers[`GET chat/rooms/${ROOM}/messages?after=12&limit=100`] = []
  api.answers[`PUT chat/rooms/${ROOM}/read`] = { lastReadId: 12, unreadCount: 0 }
  api.answers[`POST chat/rooms/${ROOM}/messages`] = { id: 13 }
  return api
}

/**
 * Mounts the site (gate, login dialog, real pages) at an address.
 * @param path - the address
 * @returns the mounted site
 */
async function mountAt(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, { global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives })] }, attachTo: document.body })
  await router.isReady()
  await settle()
  return Object.assign(wrapper, { router })
}
/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 8; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)
/**
 * Clicks a link by its text.
 * @param text - the link's text
 */
async function clickLink(text: string) {
  const link = [...document.querySelectorAll('a, [role="tab"]')].find((a) => a.textContent?.trim() === text) as HTMLElement | undefined
  expect(link, `no link "${text}"`).toBeDefined()
  link!.click()
  await settle()
}

describe('the chat page', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('opens the room in the address after your read pointer, and marks it read', async () => {
    const api = chatApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat/${ROOM}`)
    const text = wrapper.text()
    expect(text).toContain('Communications for Player One in Moonlit Hollow')
    expect(text).toContain('you post as Wolf 2')
    expect(text).toContain('7 of 10 posts left')
    expect(text).toContain('Who do we take tonight?')
    // The "New messages" line comes after your last read line (11), before 12.
    expect(text.indexOf('New messages')).toBeGreaterThan(text.indexOf('Who do we take tonight?'))
    expect(text.indexOf('New messages')).toBeLessThan(text.indexOf('Rowan, I think.'))
    expect(sent(api, 'PUT', `chat/rooms/${ROOM}/read`).length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('opens at once when its room list is already loaded (coming back to the page)', async () => {
    chatApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat/${ROOM}`)
    await wrapper.router.push('/password/request')
    await settle()
    await wrapper.router.push(`/game/${THREAD}/chat/${ROOM}`)
    await settle()
    expect(wrapper.text()).toContain('Rowan, I think.')
    wrapper.unmount()
  })

  it('with no room in the address, opens your first unread room once and stays there', async () => {
    const api = chatApi()
    const other = { ...room, roomId: 802, roomName: 'Seers' }
    api.answers[`GET games/${GAME}/chat/rooms`] = [
      { id: ROOM, name: 'Wolves', member: true, messages: null, lastMessageAt: null },
      { id: 802, name: 'Seers', member: true, messages: null, lastMessageAt: null },
    ]
    api.answers['GET chat/rooms'] = [room, other]
    const wrapper = await mountAt(`/game/${THREAD}/chat`)
    expect(wrapper.router.currentRoute.value.path).toBe(`/game/${THREAD}/chat/${ROOM}`)
    // Reading Wolves leaves Seers as the only unread room: the page must not move there.
    api.answers['GET chat/rooms'] = [{ ...room, unreadCount: 0 }, other]
    await settle()
    expect(wrapper.router.currentRoute.value.path).toBe(`/game/${THREAD}/chat/${ROOM}`)
    expect(api.calls.some((c) => c.path.startsWith('chat/rooms/802'))).toBe(false)
    // The room list marks Seers's unread line in bold.
    await wrapper.find('button.picker').trigger('click')
    await settle()
    const seers = [...document.querySelectorAll('.v-list-item')].find((i) => i.textContent?.includes('Seers'))
    expect(seers?.querySelector('b.count')?.textContent).toBe('1 new')
    wrapper.unmount()
  })

  it('sends a post with a client id when Enter is pressed', async () => {
    const api = chatApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat`)
    const box = wrapper.find('textarea[aria-label="Message"]')
    await box.setValue('**Rowan** it is')
    await box.trigger('keydown', { key: 'Enter' })
    await settle()
    const [post] = sent(api, 'POST', `chat/rooms/${ROOM}/messages`)
    expect(post?.body).toMatchObject({ text: '**Rowan** it is' })
    expect((post?.body as { clientId: string }).clientId).toMatch(/\S{6,}/)
    expect((box.element as HTMLTextAreaElement).value).toBe('')
    wrapper.unmount()
  })

  it('shows a Giphy picture from our own address, and editing gives back its address', async () => {
    const api = chatApi()
    const ours = '/ext/media.giphy.com/media/abc/giphy.gif.webp'
    const gif = 'https://media.giphy.com/media/abc/giphy.gif'
    const mine = { ...line(13, `look <a href="${gif}" target="_blank" rel="noopener noreferrer"><img src="${ours}" alt="" loading="lazy"></a>`), sender: 'me' as const, postTime: new Date().toISOString() }
    api.answers[`GET chat/rooms/${ROOM}/messages?limit=100`] = [line(11, 'Who do we take tonight?'), line(12, 'Rowan, I think.'), mine]
    const wrapper = await mountAt(`/game/${THREAD}/chat/${ROOM}`)
    expect(wrapper.find('.text img').attributes('src')).toBe(ours)
    await clickLink('Edit')
    expect((wrapper.find('textarea[aria-label="Message"]').element as HTMLTextAreaElement).value).toBe(`look ${gif}`)
    wrapper.unmount()
  })

  it('says why you can only read, with no message box', async () => {
    chatApi({}, { cannotPostReason: 'room_locked' })
    const wrapper = await mountAt(`/game/${THREAD}/chat`)
    expect(wrapper.find('textarea[aria-label="Message"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('You can read, but not post.')
    wrapper.unmount()
  })

  it('a player gets no search or Moderator Controls while the game runs', async () => {
    chatApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat`)
    expect(wrapper.text()).toContain('Game Orders')
    expect(wrapper.text()).not.toContain('Moderator Controls')
    await clickLink('Search')
    expect(wrapper.text()).toContain('Search opens to everyone once the game is Finished.')
    expect(wrapper.find('input[aria-label="Search this game\'s chat"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('a moderator searches and posts to every room', async () => {
    const api = chatApi({ you: { ...playerYou, canEdit: true, isCurrentPlayer: false, hasSeat: false } })
    api.answers[`GET games/${GAME}/chat/search?q=Rowan&limit=50`] = [{ ...line(12, 'Rowan, I think.'), roomId: ROOM, roomName: 'Wolves', threadRootId: null }]
    api.answers[`POST games/${GAME}/chat/broadcast`] = { rooms: 3 }
    const wrapper = await mountAt(`/game/${THREAD}/chat`)
    expect(wrapper.text()).not.toContain('Game Orders')
    await clickLink('Search')
    const search = wrapper.find('input[aria-label="Search this game\'s chat"]')
    await search.setValue('Rowan')
    await (search.element as HTMLInputElement).form!.dispatchEvent(new Event('submit'))
    await settle()
    expect(wrapper.find('.result').text()).toContain('Rowan, I think.')

    await clickLink('Moderator Controls')
    await wrapper.find('textarea[aria-label="Message for all rooms"]').setValue('Dawn comes in an hour.')
    const button = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === 'Send to all')
    await button!.trigger('click')
    await settle()
    expect(sent(api, 'POST', `games/${GAME}/chat/broadcast`)[0]?.body).toMatchObject({ text: 'Dawn comes in an hour.', rooms: 'all' })
    expect(wrapper.text()).toContain('Sent to 3 rooms.')
    wrapper.unmount()
  })
})

describe('the Game Orders tab', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const form = (over: Partial<OrderForm['view']> = {}, today: OrderForm['today'] = []): OrderForm => ({
    view: { day: 2, phase: 'night', actions: ['kill'], targetType: 'alive', noteAllowed: true, groupName: 'Wolves', locked: false, alive: true, ...over },
    targets: [
      { targetId: 77, daykill: false, name: 'Rowan Pike', status: 'Living' },
      { targetId: 78, daykill: false, name: 'Ash Tanner', status: 'Living' },
    ],
    rooms: [{ roomId: ROOM, name: 'Wolves', defaultOn: false }, { roomId: 802, name: 'Mod chat - Player One', defaultOn: true }],
    today,
  })
  /**
   * The chat page for a current player, on the Game Orders tab (the first tab for them).
   * @param f - the order form the server answers
   * @returns the fake API and the mounted site
   */
  async function ordersAt(f: OrderForm) {
    const api = chatApi()
    api.answers[`GET games/${GAME}/orders`] = f
    api.answers[`POST games/${GAME}/orders`] = { orderId: 1, messages: [] }
    api.answers[`PUT games/${GAME}/orders/lock`] = { locked: true }
    const wrapper = await mountAt(`/game/${THREAD}/chat/${ROOM}`)
    return { api, wrapper }
  }

  it('gives an order with its target, note and rooms (mod chat ticked at first)', async () => {
    const { api, wrapper } = await ordersAt(form())
    expect(wrapper.text()).toContain('Night 2')
    await wrapper.find('select[aria-label="Target for kill"]').setValue('77')
    await wrapper.find('input[aria-label="Note for kill"]').setValue('quietly')
    await wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === 'Submit')!.trigger('click')
    await settle()
    expect(sent(api, 'POST', `games/${GAME}/orders`)[0]?.body).toEqual({ action: 'kill', target: 77, note: 'quietly', rooms: [802] })
    expect(wrapper.text()).toContain('Your kill order is in.')
    wrapper.unmount()
  })

  it("cancels your seat's order and locks your orders, with explicit values", async () => {
    const order = { id: 5, player: 'Player One', mine: true, action: 'kill', target: 'Rowan Pike', daykill: false, note: '', at: '2026-12-24T21:00:00Z' }
    const { api, wrapper } = await ordersAt(form({}, [order]))
    expect(wrapper.text()).toContain('kill → Rowan Pike')
    await clickLink('Cancel')
    expect(sent(api, 'POST', `games/${GAME}/orders`)[0]?.body).toEqual({ action: 'kill', cancel: true, rooms: [802] })
    await clickLink('Lock my orders for today')
    expect(sent(api, 'PUT', `games/${GAME}/orders/lock`)[0]?.body).toEqual({ locked: true })
    wrapper.unmount()
  })

  it('a dead seat sees why and cannot order', async () => {
    const { wrapper } = await ordersAt(form({ alive: false }))
    expect(wrapper.text()).toContain("Your seat is dead, so you can't give orders.")
    expect(wrapper.find('select[aria-label="Target for kill"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

const setupView: ChatSetup = {
  rooms: [
    {
      id: ROOM, name: 'Wolves', lock: 'Off', maxPosts: 10, remainingPosts: 4, created: '2026-12-20T00:00:00.000Z', messageCount: 12,
      places: [
        { id: 1, seatId: 901, userId: 77, name: 'Alder Fenwick', moderator: false, guest: false, color: '#336699', alias: 'Wolf 1', hidden: false, lock: 'Off', maxPosts: null, remainingPosts: null, open: '2026-12-20T00:00:00.000Z', close: null },
        { id: 2, seatId: null, userId: 40, name: 'Moonbeam', moderator: true, guest: false, color: '#6a1b9a', alias: null, hidden: false, lock: 'Off', maxPosts: null, remainingPosts: null, open: null, close: null },
      ],
    },
  ],
  people: [
    { kind: 'seat', seatId: 901, userId: 77, name: 'Alder Fenwick', alias: null, dead: false, modChatId: null, profileColor: null },
    { kind: 'seat', seatId: 902, userId: 78, name: 'Briar Holt', alias: null, dead: false, modChatId: null, profileColor: null },
    { kind: 'moderator', seatId: null, userId: 40, name: 'Moonbeam', alias: null, dead: false, modChatId: null, profileColor: null },
  ],
}

/**
 * The answers the setup page needs, for the game's moderator.
 * @returns the fake API
 */
function setupApi(): FakeApi {
  const api = fakeApi({ me: { ...PLAYER, id: 40, name: 'Moonbeam' } })
  api.answers[`GET games/${GAME}`] = { ...summary, you: { ...playerYou, canEdit: true, isCurrentPlayer: false, hasSeat: false } }
  api.answers[`GET threads/${THREAD}`] = api.answers[`GET games/${GAME}`]
  api.answers[`GET games/${GAME}/chat/setup`] = setupView
  api.answers[`PUT games/${GAME}/chat/setup/rooms/${ROOM}/places/1/lock`] = { ok: true }
  api.answers[`POST games/${GAME}/chat/setup/rooms/delete`] = { deleted: 1 }
  return api
}

describe('the chat setup page', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('lists each room with its members; moderators have no lock or window', async () => {
    setupApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat/setup`)
    const text = wrapper.text()
    expect(text).toContain('Chat Setup for Moonlit Hollow')
    expect(text).toContain('Wolf 1 (Alder Fenwick)')
    expect(text).toContain('Room: 4 of 10 left')
    expect(text).toContain('The whole room')
    expect(text).toContain('every room, always')
    expect(wrapper.findAll('[role="radiogroup"]').length).toBe(2) // the room and Alder, not Moonbeam
    wrapper.unmount()
  })

  it('a lock sends the value chosen, never a toggle', async () => {
    const api = setupApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat/setup`)
    await wrapper.find('button[aria-label="Locked for good (only a moderator unlocks): Wolf 1 (Alder Fenwick)"]').trigger('click')
    await settle()
    expect(sent(api, 'PUT', `games/${GAME}/chat/setup/rooms/${ROOM}/places/1/lock`)[0]?.body).toEqual({ lock: 'Secure' })
    wrapper.unmount()
  })

  it('deletes the selected rooms after asking', async () => {
    const api = setupApi()
    const wrapper = await mountAt(`/game/${THREAD}/chat/setup`)
    await wrapper.find('input[aria-label="Select Wolves"]').setValue(true)
    const open = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === 'Delete selected rooms (1)')
    await open!.trigger('click')
    await settle()
    const ok = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === 'Delete')
    await ok!.trigger('click')
    await settle()
    expect(sent(api, 'POST', `games/${GAME}/chat/setup/rooms/delete`)[0]?.body).toEqual({ rooms: [ROOM] })
    wrapper.unmount()
  })

  it("shows the server's refusal word for word", async () => {
    const api = setupApi()
    api.answers[`GET games/${GAME}/chat/setup`] = () => json(409, { error: 'chat_setup_closed', message: 'Chat rooms can only be set up while the game is in Sign-up or In Progress.' })
    const wrapper = await mountAt(`/game/${THREAD}/chat/setup`)
    expect(wrapper.text()).toContain('Chat rooms can only be set up while the game is in Sign-up or In Progress.')
    wrapper.unmount()
  })
})
