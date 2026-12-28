// The fake server for mock mode (npm run dev): it stands in for the API by
// replacing the browser's fetch for /api/… and its EventSource for the live
// stream, so the app runs its real code (cassy-shared/client) against the fake
// data in data.ts. It follows the server's rules (read windows, hidden members
// and messages, aliases without avatars, post limits, read pointers, order
// rules) and answers in the API's own shapes. main.ts installs it only in mock
// mode, so none of it reaches a build.
//
// Mock-only switches, in the page's address (kept for the visit):
//   ?mock=offline   the live stream never connects (the "reconnecting" mark)
//   ?mock=online    back to normal
//   ?mock=safari    the Notifications screen as an iPhone's Safari tab shows it
//   ?mock=denied    the Notifications screen after the player said no
//   ?mock=phone     back to a phone that can get notifications
//   ?mock=broken    the game, sign-up and chat room lists answer a server error (the screens' Try again)
//   ?mock=fixed     back to normal

import type {
  ChatMessage,
  ChatPhase,
  ChatReaction,
  ChatRoom,
  ChatRoomDetail,
  LiveEventData,
  LiveEventName,
  Me,
  MyGame,
  OrderForm,
  OrderTarget,
  PastOrder,
  PushDevice,
  PushKinds,
  PushSettings,
} from 'cassy-shared/api'
import { chatMarkup, markMentions, type CannotPostReason } from 'cassy-shared/chat'
import { usePushBrowser, type PushSubscriptionJson, type PushSupport } from '@/lib/webPush'
import { avatars } from './avatars'
import * as db from './data'
import type { ChatRoomRow, ChatUserRow, MessageRow } from './data'

const LATENCY_MS = 150
const nowIso = () => new Date().toISOString()

/** A refusal, answered as the API's JSON error. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message)
  }
}

const NOT_ALLOWED = new Refusal(404, 'not_allowed', "That isn't there, or you can't see it.")
const POST_REFUSALS: Record<CannotPostReason, string> = {
  not_member: "You aren't a member of this room.",
  room_locked: 'This room is locked.',
  you_locked: "You've been locked in this room.",
  window_closed: 'This room is closed to you now.',
  game_finished: 'The game is over.',
  game_not_started: "The game hasn't started yet.",
}

// --- The login cookie ---------------------------------------------------------
// Kept in browser storage: localStorage with "Keep me logged in" (it outlives the
// browser), sessionStorage without, like the real cookie's expiry.

const SESSION_KEY = 'cassy-mock-session'
const sessionUser = (): number | null => {
  const v = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY)
  return v === null ? null : Number(v)
}
/** `?mock=breached`: your password was found in a breach (the Settings drawer's notice); `?mock=safe` undoes it. */
const BREACHED_KEY = 'cassy-mock-breached'
/** Who you are, as GET /api/me and POST /api/login answer. */
const meNow = (): Me => ({ ...db.me, passwordBreached: sessionStorage.getItem(BREACHED_KEY) === '1' })

function requireLogin(): Me {
  if (sessionUser() !== db.me.id) throw new Refusal(401, 'logged_out', 'Please log in.')
  return meNow()
}

let failedLogins = 0
let throttledUntil = 0

function login(body: { name: string; password: string; remember: boolean }): Me {
  const wait = Math.ceil((throttledUntil - Date.now()) / 1000)
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60)
    throw new Refusal(429, 'throttled', `Too many failed logins. Please wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} and try again.`, {
      'Retry-After': String(wait),
    })
  }
  const user = db.accounts.find((a) => a.name.toLowerCase() === body.name.trim().toLowerCase())
  if (!user || user.password !== body.password) {
    if (++failedLogins >= 3) {
      failedLogins = 0
      throttledUntil = Date.now() + 2 * 60 * 1000
    }
    throw new Refusal(401, 'bad_credentials', "That user name and password don't match.")
  }
  failedLogins = 0
  if (user.level === 0) throw new Refusal(403, 'blocked', 'This user has been blocked from the Cassandra site.')
  ;(body.remember ? localStorage : sessionStorage).setItem(SESSION_KEY, String(user.id))
  return meNow()
}

function logout(): void {
  localStorage.removeItem(SESSION_KEY)
  sessionStorage.removeItem(SESSION_KEY)
  broadcast('login', {})
}

// --- Chat rules ----------------------------------------------------------------

/** Your place in a room, or null (moderators have one too, usually hidden). */
const myRow = (room: ChatRoomRow): ChatUserRow | null => room.members.find((m) => m.user_id === db.me.id) ?? null

/** A room you may read, with your place in it; refused as if it didn't exist otherwise. */
function roomForMe(roomId: number): { room: ChatRoomRow; row: ChatUserRow } {
  const room = db.chatRooms.find((r) => r.id === roomId)
  const row = room && myRow(room)
  if (!room || !row) throw NOT_ALLOWED
  return { room, row }
}

const isEditor = (room: ChatRoomRow) => room.moderators.includes(db.me.id)
const inWindow = (row: ChatUserRow, m: MessageRow) => m.post_time >= row.open && m.post_time <= (row.close ?? nowIso())

/** The room's main-flow messages inside your window, oldest first. */
const mainFlow = (room: ChatRoomRow, row: ChatUserRow) =>
  db.chatMessages.filter((m) => m.room_id === room.id && m.thread_root === undefined && inWindow(row, m))

/** A thread's replies inside your window, oldest first. */
const replies = (room: ChatRoomRow, row: ChatUserRow, root: number) =>
  db.chatMessages.filter((m) => m.room_id === room.id && m.thread_root === root && inWindow(row, m))

/** The name the room shows for a user: their alias, else their name; null for a hidden member. */
function shownName(room: ChatRoomRow, userId: number): string | null {
  if (userId === db.CASSY_USER_ID) return 'Cassandra'
  const row = room.members.find((m) => m.user_id === userId)
  if (row?.alias === db.INVIS) return null
  return row?.alias ?? db.users[userId] ?? null
}

/** Why you can't post in a room, or null (chat_post_refusal). */
function postRefusal(room: ChatRoomRow, row: ChatUserRow | null): CannotPostReason | null {
  if (!row) return 'not_member'
  if (room.lock !== 'Off') return 'room_locked'
  if (row.lock !== 'Off') return 'you_locked'
  if (row.close && row.close < nowIso()) return 'window_closed'
  if (room.game_status === 'Finished') return 'game_finished'
  if (room.game_status !== 'In Progress') return 'game_not_started'
  return null
}

function reactionsOut(room: ChatRoomRow, m: MessageRow): ChatReaction[] {
  return Object.entries(m.reactions ?? {})
    .filter(([, who]) => who.length > 0)
    .map(([emoji, who]) => ({
      emoji,
      count: who.length,
      names: who.map((id) => shownName(room, id) ?? 'Someone'),
      mine: who.includes(db.me.id),
    }))
}

/** A message as you see it: never a user id, no avatar under an alias, no text when hidden from you. */
function messageOut(room: ChatRoomRow, row: ChatUserRow, m: MessageRow): ChatMessage {
  const hiddenFromMe = !!m.hidden && !isEditor(room)
  const author = room.members.find((x) => x.user_id === m.user_id)
  const name = shownName(room, m.user_id)
  let replyTo: ChatMessage['replyTo'] = null
  if (m.reply_to !== undefined) {
    const q = db.chatMessages.find((x) => x.id === m.reply_to)
    const available = !!q && inWindow(row, q) && (!q.hidden || isEditor(room))
    replyTo = {
      id: m.reply_to,
      available,
      authorName: available && q ? shownName(room, q.user_id) : null,
      message: available && q ? q.message : null,
    }
  }
  const thread = m.thread_root === undefined ? replies(room, row, m.id) : []
  const myNames = [db.me.name, row.alias].filter((n): n is string => !!n && n !== db.INVIS)
  return {
    id: m.id,
    postTime: m.post_time,
    message: hiddenFromMe ? null : m.message,
    sender: m.user_id === db.CASSY_USER_ID ? 'cassandra' : m.user_id === db.me.id ? 'me' : 'player',
    authorName: hiddenFromMe ? null : name,
    authorColor: hiddenFromMe ? '#000000' : (author?.color ?? '#9e9e9e'),
    avatar: hiddenFromMe || author?.alias ? null : (avatars[m.user_id] ?? null),
    hidden: !!m.hidden,
    editedAt: m.edited_at ?? null,
    versionsAvailable: (m.versions?.length ?? 0) > 0,
    replyTo,
    replyCount: m.thread_root === undefined ? thread.length : null,
    lastReplyAt: thread.at(-1)?.post_time ?? null,
    reactions: hiddenFromMe ? [] : reactionsOut(room, m),
    mentionsMe: !hiddenFromMe && myNames.some((n) => m.message.includes(`<span class="mention">@${n}</span>`)),
  }
}

/** The threads you're in, in a room: those you started or replied in. */
const myThreads = (room: ChatRoomRow, row: ChatUserRow) =>
  mainFlow(room, row).filter((m) => m.user_id === db.me.id || replies(room, row, m.id).some((r) => r.user_id === db.me.id))

function roomOut(room: ChatRoomRow, row: ChatUserRow): ChatRoom {
  const flow = mainFlow(room, row)
  const last = flow.at(-1) ?? null
  const limit =
    room.max_post !== null
      ? { scope: 'room' as const, max: room.max_post, remaining: Math.max(0, room.remaining_post ?? 0) }
      : row.max_post !== null
        ? { scope: 'you' as const, max: row.max_post, remaining: Math.max(0, row.remaining_post ?? 0) }
        : null
  const unread = (list: MessageRow[], after: number | null | undefined) =>
    list.filter((m) => m.id > (after ?? 0) && m.user_id !== db.me.id).length
  return {
    roomId: room.id,
    gameId: room.game_id,
    gameTitle: room.game_title,
    roomName: room.name,
    member: true,
    readsFrom: row.open,
    readsUntil: row.close,
    myAlias: row.alias && row.alias !== db.INVIS ? row.alias : null,
    hidden: row.alias === db.INVIS,
    masked: room.members.some((m) => m.alias && m.alias !== db.INVIS),
    cannotPostReason: row.alias === db.INVIS ? 'not_member' : postRefusal(room, row),
    postLimit: limit,
    lastReadId: row.last_read,
    unreadCount: unread(flow, row.last_read),
    threadUnreadCount: myThreads(room, row).reduce((n, t) => n + unread(replies(room, row, t.id), row.thread_read[t.id]), 0),
    lastMessageId: last?.id ?? null,
    lastMessageAt: last?.post_time ?? null,
    lastMessage: last && messageOut(room, row, last),
  }
}

function roomDetail(roomId: number): ChatRoomDetail {
  const { room, row } = roomForMe(roomId)
  return {
    room: roomOut(room, row),
    // Hidden members and those who left are not shown; aliases, never the names behind them.
    members: room.members
      .filter((m) => m.alias !== db.INVIS && !(m.lock !== 'Off' && m.close))
      .map((m) => ({ name: shownName(room, m.user_id) ?? '?', color: m.color, mine: m.user_id === db.me.id, replacing: null })),
  }
}

/** A page of messages: newer than `after`, older than `before`, the newest `limit` of them. */
function page(list: MessageRow[], q: URLSearchParams): MessageRow[] {
  const after = Number(q.get('after') ?? 0)
  const before = Number(q.get('before') ?? Infinity)
  const limit = q.has('limit') ? Number(q.get('limit')) : Infinity
  const inRange = list.filter((m) => m.id > after && m.id < before)
  return limit === Infinity ? inRange : inRange.slice(-limit)
}

const nextMessageId = () => db.chatMessages.reduce((max, m) => Math.max(max, m.id), 0) + 1
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const sentByClientId = new Map<string, number>()

/** Posts a message as you (or as another member, for the chatter) and tells the streams. */
function post(room: ChatRoomRow, userId: number, text: string, extra: Partial<MessageRow> = {}): MessageRow {
  const names = room.members.filter((m) => m.alias !== db.INVIS).map((m) => shownName(room, m.user_id) ?? '')
  const stored: MessageRow = {
    id: nextMessageId(),
    room_id: room.id,
    user_id: userId,
    message: markMentions(chatMarkup(escapeHtml(text)), names).html,
    post_time: nowIso(),
    ...extra,
  }
  db.chatMessages.push(stored)
  tellChat('message', room, stored)
  return stored
}

/** Sends a chat event about one message to the streams. */
function tellChat(kind: 'message' | 'edit' | 'reaction' | 'hide', room: ChatRoomRow, m: MessageRow) {
  const row = myRow(room)
  if (!row || !inWindow(row, m)) return
  const root = m.thread_root === undefined ? undefined : db.chatMessages.find((x) => x.id === m.thread_root)
  broadcast('chat', {
    kind,
    gameId: room.game_id,
    roomId: room.id,
    rootId: m.thread_root ?? null,
    message: messageOut(room, row, m),
    ...(root ? { root: messageOut(room, row, root) } : {}),
  })
}

function sendMessage(roomId: number, body: { text: string; clientId?: string; replyTo?: number; threadRoot?: number }) {
  const { room, row } = roomForMe(roomId)
  if (row.alias === db.INVIS) throw new Refusal(403, 'hidden_member', "You can't do that while hidden in this room.")
  const refusal = postRefusal(room, row)
  if (refusal) throw new Refusal(403, refusal, POST_REFUSALS[refusal])
  if (body.clientId && sentByClientId.has(body.clientId)) return { id: sentByClientId.get(body.clientId)! }
  if (body.text.trim() === '') throw new Refusal(400, 'empty_message', 'There is no message to send.')
  const stored = post(room, db.me.id, body.text, {
    ...(body.replyTo ? { reply_to: body.replyTo } : {}),
    ...(body.threadRoot ? { thread_root: body.threadRoot } : {}),
  })
  if (body.clientId) sentByClientId.set(body.clientId, stored.id)
  // Posting reads everything before it.
  if (body.threadRoot) row.thread_read[body.threadRoot] = stored.id
  else row.last_read = stored.id
  // Count down any limit; at 0 the room or your place locks, as the database does.
  if (room.max_post !== null) {
    room.remaining_post = (room.remaining_post ?? room.max_post) - 1
    if (room.remaining_post <= 0) room.lock = 'On'
  }
  if (row.max_post !== null) {
    row.remaining_post = (row.remaining_post ?? row.max_post) - 1
    if (row.remaining_post <= 0) row.lock = 'On'
  }
  return { id: stored.id }
}

/** The message by id, in a room you may read and inside your window. */
function messageForMe(id: number): { room: ChatRoomRow; row: ChatUserRow; m: MessageRow } {
  const m = db.chatMessages.find((x) => x.id === id)
  if (!m) throw NOT_ALLOWED
  const { room, row } = roomForMe(m.room_id)
  if (!inWindow(row, m)) throw NOT_ALLOWED
  return { room, row, m }
}

function markRead(roomId: number, upTo: number | null | undefined) {
  const { room, row } = roomForMe(roomId)
  const flow = mainFlow(room, row)
  row.last_read = Math.max(row.last_read ?? 0, upTo ?? flow.at(-1)?.id ?? 0)
  broadcast('read', { gameId: room.game_id, roomId: room.id, rootId: null })
  return { lastReadId: row.last_read, unreadCount: roomOut(room, row).unreadCount }
}

function markThreadRead(root: number, upTo: number | null | undefined) {
  const { room, row } = messageForMe(root)
  const list = replies(room, row, root)
  row.thread_read[root] = Math.max(row.thread_read[root] ?? 0, upTo ?? list.at(-1)?.id ?? root)
  broadcast('read', { gameId: room.game_id, roomId: room.id, rootId: root })
  const unread = list.filter((m) => m.id > row.thread_read[root]! && m.user_id !== db.me.id).length
  return { lastReadId: row.thread_read[root]!, unreadCount: unread }
}

// --- Game orders -----------------------------------------------------------------

const MOD_CHAT = /Mod chat -/
const actionKey = (a: string) => a.trimEnd().toLowerCase()

function gameFor(gameId: number) {
  const game = db.games.find((g) => g.id === gameId)
  const seat = db.seatOrders[gameId]
  if (!game || !seat) throw new Refusal(403, 'no_seat', "You don't hold a seat in this game.")
  return { game, seat }
}

/** The orders that count today: the latest per action, unless that one is a cancel. */
function todays(gameId: number): PastOrder[] {
  const { game, seat } = gameFor(gameId)
  const latest = new Map<string, PastOrder>()
  for (const o of seat.orders) if (o.day === game.day && !latest.has(actionKey(o.action))) latest.set(actionKey(o.action), o)
  return [...latest.values()].filter((o) => !o.canceled)
}

function targetsFor(gameId: number): OrderTarget[] {
  const { game, seat } = gameFor(gameId)
  if (seat.target_type === 'none') return []
  const people: OrderTarget[] = seat.players
    .filter((p) => (seat.target_type === 'alive' ? p.status === 'Living' : seat.target_type === 'dead' ? p.status === 'Dead' : true))
    .map((p) => ({ targetId: p.id, daykill: false, name: p.name, status: p.status }))
  const victim: OrderTarget = { targetId: null, daykill: true, name: 'Day kill victim', status: 'Day kill' }
  return seat.target_type !== 'alive' && game.phase === 'day' ? [victim, ...people] : people
}

function orderFormFor(gameId: number): OrderForm {
  const { game, seat } = gameFor(gameId)
  return {
    view: {
      day: game.day,
      phase: game.phase,
      actions: seat.actions,
      targetType: seat.target_type,
      noteAllowed: seat.note,
      groupName: seat.group,
      locked: seat.locked,
      alive: seat.alive,
    },
    targets: targetsFor(gameId),
    rooms: db.chatRooms
      .filter((r) => r.game_id === gameId && postRefusal(r, myRow(r)) === null && myRow(r)?.alias !== db.INVIS)
      .map((r) => ({ roomId: r.id, name: r.name, defaultOn: MOD_CHAT.test(r.name) })),
    today: todays(gameId).map((o) => ({
      id: o.id,
      player: o.player,
      mine: o.mine,
      action: o.action,
      target: o.target,
      daykill: o.daykill,
      note: o.note,
      at: o.at,
    })),
  }
}

function myGames(): MyGame[] {
  return db.games.map((g) => {
    const seat = db.seatOrders[g.id]
    if (!seat || seat.actions.length === 0) return { ...g, orders: null }
    const ordered = new Set(todays(g.id).map((o) => actionKey(o.action)))
    return {
      ...g,
      orders: {
        actionCount: seat.actions.length,
        orderCount: seat.actions.filter((a) => ordered.has(actionKey(a))).length,
        locked: seat.locked,
        alive: seat.alive,
      },
    }
  })
}

function giveOrder(
  gameId: number,
  body: { action: string; target?: number; daykillVictim?: boolean; note?: string; rooms?: number[]; cancel?: boolean },
) {
  const { game, seat } = gameFor(gameId)
  if (!seat.alive) throw new Refusal(409, 'dead', "Dead players can't give orders.")
  if (seat.locked) throw new Refusal(409, 'locked', 'Your orders are locked. Unlock them to make changes.')
  if (!seat.actions.some((a) => actionKey(a) === actionKey(body.action))) throw new Refusal(400, 'bad_action', "That action isn't one of yours.")
  let target: string | null = null
  let daykill = false
  let note = body.note ?? ''
  if (body.cancel) {
    const standing = todays(gameId).find((o) => actionKey(o.action) === actionKey(body.action))
    if (!standing) throw new Refusal(409, 'nothing_to_cancel', 'There is no order for that action to cancel today.')
    target = standing.target
    note = ''
  } else if (body.daykillVictim) {
    if (game.phase === 'night') throw new Refusal(409, 'daykill_at_night', "It's night: choose the player by name, not today's day kill victim.")
    target = 'Day kill victim'
    daykill = true
  } else if (body.target !== undefined) {
    const t = targetsFor(gameId).find((x) => x.targetId === body.target)
    if (!t) throw new Refusal(400, 'bad_target', "That player can't be the target of this action.")
    target = t.name
  } else if (seat.target_type !== 'none') {
    throw new Refusal(400, 'target_required', 'Choose a target.')
  }
  if (note && !seat.note) throw new Refusal(400, 'bad_text', "This action doesn't take a note.")
  const rooms = orderFormFor(gameId).rooms
  if ((body.rooms ?? []).some((id) => !rooms.some((r) => r.roomId === id))) throw new Refusal(400, 'bad_room', "Orders can't be posted to that room.")

  const id = db.newOrderId()
  seat.orders.unshift({
    id, day: game.day, player: db.me.name, mine: true, action: body.action, target, daykill,
    note: escapeHtml(note), canceled: !!body.cancel, at: nowIso(),
  })
  const words = [body.cancel ? `Canceled ${body.action}` : body.action, target, note].filter(Boolean).join(' ')
  const messages = (body.rooms ?? []).map((roomId) => {
    const room = db.chatRooms.find((r) => r.id === roomId)!
    return { roomId, messageId: post(room, db.me.id, `**${words}**`).id }
  })
  broadcast('orders', { gameId })
  return { orderId: id, messages }
}

function setLock(gameId: number, locked: boolean) {
  const { seat } = gameFor(gameId)
  if (locked && !seat.alive) throw new Refusal(409, 'dead', "Dead players can't give orders.")
  seat.locked = locked
  broadcast('orders', { gameId })
  return { locked }
}

// --- Notifications (Web Push) ------------------------------------------------------

const ALL_ON: PushKinds = { messages: true, mentionsThreads: true, dusk: true, dawn: true }
const pushDevices: PushDevice[] = [
  { id: 41, app: 'desktop', label: 'Chrome on Mac', kinds: { ...ALL_ON, dawn: false }, createdAt: '2026-12-20T15:02:00Z', lastOkAt: '2026-12-25T01:40:00Z' },
  { id: 42, app: 'mobile', label: 'Safari on iPad', kinds: ALL_ON, createdAt: '2026-12-22T03:11:00Z', lastOkAt: '2026-12-24T22:05:00Z' },
]
const pushSettings: PushSettings = {
  kinds: ALL_ON,
  updatedAt: null,
  mutedGames: [{ id: 2107, title: db.games.find((g) => g.id === 2107)!.title, threadId: 3765531 }],
}

/** Each mock device's endpoint, which the API never sends back. */
const pushEndpoints = new Map<number, string>([[41, 'mock://desktop-41'], [42, 'mock://iphone-42']])
let nextPushId = 43

// This phone, in place of the browser's pushManager and Notification permission:
// "subscribed" while sessionStorage has an endpoint for it.
const PUSH_SUB_KEY = 'cassy-mock-push'
const PUSH_MODE_KEY = 'cassy-mock-push-mode'
const fakePush = {
  support: (): PushSupport => {
    const mode = sessionStorage.getItem(PUSH_MODE_KEY)
    return mode === 'safari' ? 'home-screen' : mode === 'denied' ? 'denied' : 'ready'
  },
  current: async (): Promise<PushSubscriptionJson | null> => {
    const endpoint = sessionStorage.getItem(PUSH_SUB_KEY)
    return endpoint ? { endpoint, keys: { p256dh: 'mock-p256dh', auth: 'mock-auth' } } : null
  },
  subscribe: async (): Promise<PushSubscriptionJson | null> => {
    await new Promise((resolve) => setTimeout(resolve, 400)) // the permission prompt
    const endpoint = `mock://this-phone-${Date.now().toString(36)}`
    sessionStorage.setItem(PUSH_SUB_KEY, endpoint)
    return { endpoint, keys: { p256dh: 'mock-p256dh', auth: 'mock-auth' } }
  },
  unsubscribe: async () => sessionStorage.removeItem(PUSH_SUB_KEY),
  label: () => 'Safari on iPhone',
}

function setMute(gameId: number, muted: boolean): PushSettings {
  const game = db.games.find((g) => g.id === gameId)
  if (!game) throw new Refusal(404, 'game_not_found', "That game doesn't exist.")
  pushSettings.mutedGames = pushSettings.mutedGames.filter((g) => g.id !== gameId)
  if (muted) pushSettings.mutedGames.unshift({ id: game.id, title: game.title, threadId: game.threadId })
  return pushSettings
}

// --- Routes --------------------------------------------------------------------------

type Handler = (m: RegExpMatchArray, body: never, query: URLSearchParams) => unknown
/** Each route: method, path pattern (after /api/), handler; `public` routes need no login. */
const ROUTES: [method: string, path: RegExp, handler: Handler, isPublic?: boolean][] = [
  ['POST', /^login$/, (_m, body) => login(body), true],
  ['POST', /^logout$/, () => logout(), true],
  ['GET', /^me$/, () => requireLogin()],
  // The real one sends a BGG GeekMail; the mock only says it would.
  ['POST', /^password-request$/, (_m, body: { name: string }) => {
    if (!body.name.trim()) throw new Refusal(400, 'bad_request', 'Type your BGG user name (up to 50 characters).')
    return { name: body.name.trim() }
  }, true],
  ['GET', /^games\/mine$/, () => myGames()],
  ['GET', /^signups$/, () => db.signups],
  ['GET', /^chat\/rooms$/, () => db.chatRooms.flatMap((r) => { const row = myRow(r); return row ? [roomOut(r, row)] : [] })],
  ['GET', /^chat\/rooms\/(\d+)$/, (m) => roomDetail(Number(m[1]))],
  ['GET', /^chat\/rooms\/(\d+)\/messages$/, (m, _b, q) => {
    const { room, row } = roomForMe(Number(m[1]))
    return page(mainFlow(room, row), q).map((x) => messageOut(room, row, x))
  }],
  ['GET', /^chat\/rooms\/(\d+)\/phases$/, (m): ChatPhase[] => db.gamePhases[roomForMe(Number(m[1])).room.game_id] ?? []],
  ['POST', /^chat\/rooms\/(\d+)\/messages$/, (m, body) => sendMessage(Number(m[1]), body)],
  ['PUT', /^chat\/rooms\/(\d+)\/read$/, (m, body: { upTo?: number | null }) => markRead(Number(m[1]), body.upTo)],
  ['GET', /^chat\/threads\/(\d+)\/messages$/, (m, _b, q) => {
    const { room, row, m: root } = messageForMe(Number(m[1]))
    return [root, ...page(replies(room, row, root.id), q)].map((x) => messageOut(room, row, x))
  }],
  ['PUT', /^chat\/threads\/(\d+)\/read$/, (m, body: { upTo?: number | null }) => markThreadRead(Number(m[1]), body.upTo)],
  ['PUT', /^chat\/messages\/(\d+)$/, (m, body: { text: string }) => {
    const { room, m: msg } = messageForMe(Number(m[1]))
    if (msg.user_id !== db.me.id) throw new Refusal(403, 'not_yours', 'You can only edit your own messages.')
    if (Date.now() - Date.parse(msg.post_time) > 5 * 60 * 1000) throw new Refusal(409, 'too_late', 'Messages can only be edited for 5 minutes after posting.')
    const html = chatMarkup(escapeHtml(body.text))
    if (html === msg.message) return { editedAt: null }
    msg.versions = [...(msg.versions ?? []), { message: msg.message, replaced_at: nowIso() }]
    msg.message = html
    msg.edited_at = nowIso()
    tellChat('edit', room, msg)
    return { editedAt: msg.edited_at }
  }],
  ['GET', /^chat\/messages\/(\d+)\/versions$/, (m) => {
    const { m: msg } = messageForMe(Number(m[1]))
    return (msg.versions ?? []).map((v) => ({ message: v.message, replacedAt: v.replaced_at }))
  }],
  ['PUT', /^chat\/messages\/(\d+)\/reactions$/, (m, body: { emoji: string; on: boolean }) => {
    const { room, m: msg } = messageForMe(Number(m[1]))
    const who = (msg.reactions ??= {})[body.emoji] ?? []
    msg.reactions[body.emoji] = body.on ? [...who.filter((id) => id !== db.me.id), db.me.id] : who.filter((id) => id !== db.me.id)
    tellChat('reaction', room, msg)
    return { reactions: reactionsOut(room, msg) }
  }],
  ['GET', /^games\/(\d+)\/orders$/, (m) => orderFormFor(Number(m[1]))],
  ['GET', /^games\/(\d+)\/orders\/history$/, (m) => gameFor(Number(m[1])).seat.orders],
  ['POST', /^games\/(\d+)\/orders$/, (m, body) => giveOrder(Number(m[1]), body)],
  ['PUT', /^games\/(\d+)\/orders\/lock$/, (m, body: { locked: boolean }) => setLock(Number(m[1]), body.locked)],
  ['POST', /^live\/typing$/, () => undefined],
  ['GET', /^push\/key$/, () => ({ publicKey: 'BMockKeyForTheMockupOnly' }), true],
  ['GET', /^me\/push\/subscriptions$/, () => pushDevices],
  ['PUT', /^me\/push\/subscriptions\/(\d+)$/, (m, body: { kinds: PushKinds }) => {
    const device = pushDevices.find((d) => d.id === Number(m[1]))
    if (!device) throw NOT_ALLOWED
    device.kinds = body.kinds
    pushSettings.kinds = body.kinds
    pushSettings.updatedAt = nowIso()
    return device
  }],
  ['DELETE', /^me\/push\/subscriptions\/(\d+)$/, (m) => {
    const i = pushDevices.findIndex((d) => d.id === Number(m[1]))
    if (i >= 0) pushDevices.splice(i, 1)
  }],
  ['POST', /^me\/push\/subscriptions$/, (_m, body: { endpoint: string; app: PushDevice['app']; label?: string }) => {
    const known = pushDevices.find((d) => pushEndpoints.get(d.id) === body.endpoint)
    if (known) return known
    const device: PushDevice = {
      id: nextPushId++,
      app: body.app,
      label: body.label ?? null,
      kinds: { ...pushSettings.kinds },
      createdAt: nowIso(),
      lastOkAt: null,
    }
    pushEndpoints.set(device.id, body.endpoint)
    pushDevices.unshift(device)
    return device
  }],
  ['DELETE', /^me\/push\/subscriptions$/, (_m, body: { endpoint: string }) => {
    const i = pushDevices.findIndex((d) => pushEndpoints.get(d.id) === body.endpoint)
    if (i >= 0) pushDevices.splice(i, 1)
  }],
  ['GET', /^me\/push\/settings$/, () => pushSettings],
  ['PUT', /^me\/push\/settings$/, (_m, body: { kinds: PushKinds }) => {
    pushSettings.kinds = body.kinds
    pushSettings.updatedAt = nowIso()
    return pushSettings
  }],
  ['PUT', /^me\/push\/mutes\/(\d+)$/, (m) => setMute(Number(m[1]), true)],
  ['DELETE', /^me\/push\/mutes\/(\d+)$/, (m) => setMute(Number(m[1]), false)],
  ['POST', /^me\/push\/test$/, () => ({ devices: pushDevices.length })],
]

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })

/** Answers one API request from the fake data. */
async function answer(method: string, path: string, query: URLSearchParams, body: unknown): Promise<Response> {
  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS))
  for (const [m, pattern, handler, isPublic] of ROUTES) {
    const match = m === method ? path.match(pattern) : null
    if (!match) continue
    try {
      if (!isPublic) requireLogin()
      const out = handler(match, body as never, query)
      return out === undefined ? new Response(null, { status: 204 }) : json(200, structuredClone(out))
    } catch (e) {
      if (!(e instanceof Refusal)) throw e
      return json(e.status, { error: e.code, message: e.message }, e.headers)
    }
  }
  return json(404, { error: 'not_found', message: `The mock has no ${method} /api/${path}.` })
}

// --- The live stream ----------------------------------------------------------------

/** Every open fake stream. */
const streams = new Set<MockEventSource>()
let eventId = 1000

/** Sends an event to every open stream (typing only to the streams on that room). */
function broadcast<K extends LiveEventName>(name: K, data: LiveEventData<K>, room?: number) {
  const id = eventId++
  setTimeout(() => {
    for (const s of streams) if (room === undefined || s.room === room) s.deliver(name, data, id)
  }, 60)
}

/** The live stream's stand-in: what openLive (cassy-shared/client) uses of an EventSource. */
class MockEventSource extends EventTarget {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  readonly CONNECTING = 0
  readonly OPEN = 1
  readonly CLOSED = 2
  readyState = 0
  onerror: ((ev: Event) => void) | null = null
  onmessage: ((ev: MessageEvent) => void) | null = null
  onopen: ((ev: Event) => void) | null = null
  readonly url: string
  readonly withCredentials: boolean
  /** The chat room this stream is on (typing goes only there). */
  readonly room: number | null

  constructor(url: string | URL, init?: EventSourceInit) {
    super()
    this.url = String(url)
    this.withCredentials = !!init?.withCredentials
    const room = new URL(this.url, location.origin).searchParams.get('room')
    this.room = room === null ? null : Number(room)
    setTimeout(() => {
      if (this.readyState === MockEventSource.CLOSED) return
      if (sessionStorage.getItem(OFFLINE_KEY) === '1' || sessionUser() === null) {
        // Offline: the browser keeps trying (CONNECTING), and says so with an error.
        this.onerror?.(new Event('error'))
        return
      }
      this.readyState = MockEventSource.OPEN
      streams.add(this)
      this.deliver('hello', { stream: `mock-${eventId}`, position: eventId }, eventId)
    }, 300)
  }

  /** Hands one event to the listeners, as the browser does. */
  deliver(name: string, data: unknown, id: number) {
    if (this.readyState !== MockEventSource.OPEN) return
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data), lastEventId: String(id) }))
  }

  close() {
    this.readyState = MockEventSource.CLOSED
    streams.delete(this)
  }
}

// Other players chatting, so the live stream shows something: every 25 seconds
// someone else in one of your open rooms starts typing, then posts.
const CHATTER = ['Anyone awake?', 'I have a theory about yesterday…', 'Vote incoming.', 'Hmm.', 'Who has a claim?', 'Not me!']
let chatterTurn = 0
function chatter() {
  if (sessionUser() === null) return
  const rooms = db.chatRooms.filter((r) => {
    const row = myRow(r)
    return r.lock === 'Off' && row && !row.close && row.alias !== db.INVIS
  })
  const turn = chatterTurn++
  const room = rooms[turn % rooms.length]
  const other = room?.members.find((m) => m.user_id !== db.me.id && m.alias !== db.INVIS && !m.close)
  if (!room || !other) return
  const name = shownName(room, other.user_id) ?? 'Someone'
  broadcast('typing', { roomId: room.id, name, color: other.color }, room.id)
  setTimeout(() => post(room, other.user_id, CHATTER[turn % CHATTER.length] ?? 'Hmm.'), 4000)
}

const OFFLINE_KEY = 'cassy-mock-offline'
/** `?mock=broken`: the three lists the tabs open with answer a server error; `?mock=fixed` undoes it. */
const BROKEN_KEY = 'cassy-mock-broken'
const BROKEN = new Set(['games/mine', 'signups', 'chat/rooms'])

/** Puts the fake server in place of the API: fetch for /api/… and the EventSource. */
export function installMockApi(): void {
  const mode = new URLSearchParams(location.search).get('mock')
  if (mode === 'offline') sessionStorage.setItem(OFFLINE_KEY, '1')
  if (mode === 'online') sessionStorage.removeItem(OFFLINE_KEY)
  if (mode === 'safari' || mode === 'denied') sessionStorage.setItem(PUSH_MODE_KEY, mode)
  if (mode === 'phone') sessionStorage.removeItem(PUSH_MODE_KEY)
  if (mode === 'breached') sessionStorage.setItem(BREACHED_KEY, '1')
  if (mode === 'safe') sessionStorage.removeItem(BREACHED_KEY)
  if (mode === 'broken') sessionStorage.setItem(BROKEN_KEY, '1')
  if (mode === 'fixed') sessionStorage.removeItem(BROKEN_KEY)
  usePushBrowser(fakePush)

  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.origin)
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init)
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : {}
    const path = url.pathname.slice('/api/'.length)
    if (method === 'GET' && BROKEN.has(path) && sessionStorage.getItem(BROKEN_KEY) === '1') {
      return json(500, { error: 'server_error', message: 'Something went wrong on the server. Please try again.' })
    }
    return answer(method, url.pathname.slice('/api/'.length), url.searchParams, body)
  }
  window.EventSource = MockEventSource as unknown as typeof EventSource
  setInterval(chatter, 25_000)
}
