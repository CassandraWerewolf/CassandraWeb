// The shared chat store (cassy-shared/queries chatStore.ts), which both apps use,
// on a fake API: a room opens back at your first unread line, older pages load
// on request, a post that lost its answer is sent once more with the same client
// id (so it never posts twice), and lines from the live stream land in the open
// room, the thread and the room list's unread count. Typing notes run out.
import { PiniaColada } from '@pinia/colada'
import { flushPromises } from '@vue/test-utils'
import { PAGE_MAX, type ChatMessage, type ChatRoom } from 'cassy-shared/api'
import { useChatStore } from 'cassy-shared/queries'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'

const ROOM = 5

/**
 * A chat message as the API sends it.
 * @param id - its id
 * @param extra - fields to change (sender, replyCount, …)
 * @returns the message
 */
function message(id: number, extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    postTime: `2026-12-25T12:${String(id % 60).padStart(2, '0')}:00Z`,
    message: `Line ${id}`,
    sender: 'player',
    authorName: 'Howl',
    authorColor: '#336699',
    avatar: null,
    hidden: false,
    editedAt: null,
    versionsAvailable: false,
    replyTo: null,
    replyCount: 0,
    lastReplyAt: null,
    reactions: [],
    mentionsMe: false,
    ...extra,
  }
}

/** The room on the list, with this many unread lines. */
const room = (unread: number): ChatRoom => ({
  roomId: ROOM,
  gameId: 9,
  gameTitle: 'Tiny Town',
  roomName: 'Wolf chat',
  member: true,
  readsFrom: null,
  readsUntil: null,
  myAlias: null,
  hidden: false,
  masked: false,
  cannotPostReason: null,
  postLimit: null,
  lastReadId: 100,
  unreadCount: unread,
  threadUnreadCount: 0,
  lastMessageId: 250,
  lastMessageAt: '2026-12-25T12:10:00Z',
  lastMessage: null,
})

/** The room's messages on the fake server: ids 1-250. */
const ALL = Array.from({ length: 250 }, (_, i) => message(i + 1))
/** Every API call, in order: "METHOD path?query". */
let calls: string[] = []
/** Posts the server received, by client id. */
let posts: string[] = []
/** The next post's answer gets lost on the way back (the post itself arrives). */
let losePostAnswer = false

/**
 * One page of the room, as GET …/messages answers: the newest `limit` before
 * `before`, or everything after `after`.
 * @param q - the query string
 * @returns the page, oldest first
 */
function page(q: URLSearchParams): ChatMessage[] {
  const limit = Number(q.get('limit') ?? PAGE_MAX)
  if (q.has('after')) return ALL.filter((m) => m.id > Number(q.get('after'))).slice(0, limit)
  const before = q.has('before') ? Number(q.get('before')) : Infinity
  return ALL.filter((m) => m.id < before).slice(-limit)
}

beforeEach(() => {
  calls = []
  posts = []
  losePostAnswer = false
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const url = new URL(input, 'http://x')
    const path = url.pathname.replace(/^\/api\//, '')
    calls.push(`${method} ${path}${url.search}`)
    if (path === 'me') return Response.json({ id: 7, name: 'Todd', level: 3, avatar: null, passwordBreached: false })
    if (path === 'chat/rooms') return Response.json([room(3)])
    if (path === `chat/rooms/${ROOM}/messages`) return Response.json(page(url.searchParams))
    if (method === 'POST' && path === `chat/rooms/${ROOM}/messages`) throw new Error('unreachable')
    if (path === `chat/rooms/${ROOM}/read`) return Response.json({ lastReadId: 250, unreadCount: 0 })
    if (path === 'chat/threads/40/messages') return Response.json([message(40, { replyCount: 1 }), message(260, { replyCount: null })])
    throw new Error(`no fake for ${method} ${path}`)
  })
  // Posting: the fake keeps each client id; a lost answer still posted.
  const answer = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://x')
    if (init?.method === 'POST' && url.pathname === `/api/chat/rooms/${ROOM}/messages`) {
      const { clientId } = JSON.parse(String(init.body)) as { clientId: string }
      calls.push(`POST chat/rooms/${ROOM}/messages`)
      if (!posts.includes(clientId)) {
        posts.push(clientId)
        ALL.push(message(ALL.length + 1, { sender: 'me', authorName: 'Todd' }))
      }
      if (losePostAnswer) {
        losePostAnswer = false
        throw new TypeError('Failed to fetch')
      }
      return Response.json({ id: ALL.length })
    }
    return answer(input, init)
  })
  const app = createApp({})
  const pinia = createPinia()
  app.use(pinia).use(PiniaColada)
  setActivePinia(pinia)
})

afterEach(() => {
  ALL.length = 250
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the shared chat store', () => {
  it('opens a room back at your first unread line, then loads older pages on request', async () => {
    const chat = useChatStore()
    await chat.loadMessages(ROOM, 100)
    // Newest page (151-250), then one older page to reach 101, the first unread.
    expect(chat.messagesByRoom[ROOM]?.[0]?.id).toBe(51)
    expect(chat.messagesByRoom[ROOM]?.at(-1)?.id).toBe(250)
    expect(chat.hasOlder[ROOM]).toBe(true)
    expect(await chat.loadOlder(ROOM)).toBe(false) // 1-50: the start of the room
    expect(chat.messagesByRoom[ROOM]?.length).toBe(250)
  })

  it('sends a post once more with the same client id when its answer is lost, and it posts once', async () => {
    const chat = useChatStore()
    await chat.loadMessages(ROOM)
    losePostAnswer = true
    await chat.send(ROOM, 'Vote incoming.')
    expect(calls.filter((c) => c === `POST chat/rooms/${ROOM}/messages`)).toHaveLength(2)
    expect(posts).toHaveLength(1)
    // The stream was quiet, so the store fetched the new line itself.
    expect(chat.messagesByRoom[ROOM]?.at(-1)).toMatchObject({ id: 251, sender: 'me' })
  })

  it('counts a new line from the stream as unread, except in the room on screen or your own', async () => {
    const chat = useChatStore()
    await flushPromises()
    await vi.waitFor(() => expect(chat.loaded).toBe(true))
    await chat.loadMessages(ROOM)

    chat.receive({ kind: 'message', gameId: 9, roomId: ROOM, rootId: null, message: message(251) })
    expect(chat.roomById(ROOM)?.unreadCount).toBe(4)
    expect(chat.roomById(ROOM)?.lastMessageId).toBe(251)
    expect(chat.messagesByRoom[ROOM]?.at(-1)?.id).toBe(251)
    expect(chat.unreadRoomCount).toBe(1)

    chat.viewing = ROOM
    chat.receive({ kind: 'message', gameId: 9, roomId: ROOM, rootId: null, message: message(252) })
    chat.viewing = null
    chat.receive({ kind: 'message', gameId: 9, roomId: ROOM, rootId: null, message: message(253, { sender: 'me' }) })
    expect(chat.roomById(ROOM)?.unreadCount).toBe(4)

    // The same line twice (a reconnect replays it): still one copy.
    chat.receive({ kind: 'message', gameId: 9, roomId: ROOM, rootId: null, message: message(253, { sender: 'me' }) })
    expect(chat.messagesByRoom[ROOM]?.filter((m) => m.id === 253)).toHaveLength(1)
  })

  it('puts a thread reply into the open thread and updates its first message', async () => {
    const chat = useChatStore()
    await chat.loadMessages(ROOM, 30) // back far enough for the thread's first message, 40
    await chat.loadThread(40)
    chat.receive({
      kind: 'message',
      gameId: 9,
      roomId: ROOM,
      rootId: 40,
      message: message(261, { replyCount: null }),
      root: message(40, { replyCount: 2 }),
    })
    expect(chat.threads[40]?.map((m) => m.id)).toEqual([40, 260, 261])
    expect(chat.messagesByRoom[ROOM]?.find((m) => m.id === 40)?.replyCount).toBe(2)
    // Not a main-flow line: the room's own list didn't grow.
    expect(chat.messagesByRoom[ROOM]?.at(-1)?.id).toBe(250)
  })

  it('shows an edit or reaction wherever the message is loaded', async () => {
    const chat = useChatStore()
    await chat.loadMessages(ROOM)
    chat.receive({ kind: 'edit', gameId: 9, roomId: ROOM, rootId: null, message: message(250, { message: 'Changed', editedAt: '2026-12-25T12:11:00Z' }) })
    expect(chat.messagesByRoom[ROOM]?.at(-1)).toMatchObject({ message: 'Changed' })
  })

  it('lets a typing note run out, and a posted line clears its typist at once', async () => {
    vi.useFakeTimers()
    const chat = useChatStore()
    chat.typed({ roomId: ROOM, name: 'Howl', color: '#336699' })
    chat.typed({ roomId: ROOM, name: 'Bram', color: null })
    expect(chat.typing[ROOM]?.map((t) => t.name)).toEqual(['Howl', 'Bram'])
    chat.receive({ kind: 'message', gameId: 9, roomId: ROOM, rootId: null, message: message(251) }) // from Howl
    expect(chat.typing[ROOM]?.map((t) => t.name)).toEqual(['Bram'])
    vi.advanceTimersByTime(6100)
    expect(chat.typing[ROOM]).toEqual([])
  })
})
