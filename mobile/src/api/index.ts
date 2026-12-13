// The app's only data source. Stores call these functions; screens never do.
// Phase 1: served from mock data in memory. Phase 2: same function names and
// return shapes, backed by fetch() calls to a PHP JSON API.

import * as mock from '@/mock/data'
import { ApiError } from './errors'
import { chatMarkup } from '@/lib/chatFormat'
import type { ChatRoomRow, ChatUserRow, GameActionsRow, MessageRow } from '@/mock/data'
import type {
  ActionResult,
  ActionStatus,
  CannotPostReason,
  ChatMessage,
  ChatRoom,
  Game,
  GameActions,
  LoginRequest,
  Me,
  Order,
  OrderRequest,
  PostLimit,
  RoomMember,
  SendResult,
  Signup,
  Target,
} from './types'

/** True while the app runs on fake data (the login screen shows test accounts). */
export const isMock = true

const LATENCY_MS = 150
const respond = <T>(value: T): Promise<T> =>
  new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS))

// --- Permission checks: the same rules as the main site ---------------------
// Phase 2 moves these into PHP. The app must never receive more than the main
// site would show this player.

const INVIS = '<!-- invis -->'
const nowIso = () => new Date().toISOString()

/** Your Chat_users row, or null if you are not in the room (can_read_chat_room). */
const myRow = (room: ChatRoomRow): ChatUserRow | null => room.members.find((m) => m.user_id === mock.me.id) ?? null

function roomForMe(roomId: number): { room: ChatRoomRow; row: ChatUserRow } | null {
  const room = mock.chatRooms.find((r) => r.id === roomId)
  const row = room && myRow(room)
  return room && row ? { room, row } : null
}

/** Your read window (game_chat_functions.php): after `open`, before `close` (or now). */
function inWindow(row: ChatUserRow, m: MessageRow): boolean {
  return m.post_time > row.open && m.post_time < (row.close ?? nowIso())
}

/** Messages you may see in this room, oldest first. */
function visibleMessages(room: ChatRoomRow, row: ChatUserRow): MessageRow[] {
  return mock.chatMessages.filter((m) => m.room_id === room.id && inWindow(row, m))
}

/**
 * Whether you may post, and if not, why: chat_user_can_post() in get_game_chat.php.
 * Moderators are not modelled here (the app is for players); before the game
 * starts only moderators may post.
 */
type PostPermission = { can_post: boolean; cannot_post_reason: CannotPostReason | null }

function postPermission(room: ChatRoomRow): PostPermission {
  const row = myRow(room)
  if (!row) return { can_post: false, cannot_post_reason: 'not_member' }
  if (room.lock !== 'Off') return { can_post: false, cannot_post_reason: 'room_locked' }
  if (row.lock !== 'Off') return { can_post: false, cannot_post_reason: 'you_locked' }
  if (row.close && row.close < nowIso()) return { can_post: false, cannot_post_reason: 'window_closed' }
  if (room.game_status === 'Finished') return { can_post: false, cannot_post_reason: 'game_finished' }
  if (room.game_status !== 'In Progress') return { can_post: false, cannot_post_reason: 'game_not_started' }
  return { can_post: true, cannot_post_reason: null }
}

/** How a poster is shown: coalesce(alias, name), as on the main site. Never a user id. */
function authorOf(room: ChatRoomRow, userId: number): Pick<ChatMessage, 'from' | 'author'> {
  if (userId === mock.CASSY_USER_ID) return { from: 'cassy', author: { name: 'Cassy', color: null } }
  const row = room.members.find((m) => m.user_id === userId)
  const name = row?.alias === INVIS ? null : (row?.alias ?? mock.users[userId] ?? null)
  return {
    from: userId === mock.me.id ? 'me' : 'player',
    author: { name, color: row?.color ?? null },
  }
}

/** A message as the app receives it: no user_id. */
function messageOut(room: ChatRoomRow, m: MessageRow): ChatMessage {
  return {
    id: m.id,
    room_id: m.room_id,
    post_time: m.post_time,
    message: m.message,
    action: m.action ?? null,
    ...authorOf(room, m.user_id),
  }
}

/**
 * Members the main site lists (game_chat_functions.php): not hidden, not gone.
 * Name is the alias when there is one; never the real name behind it.
 */
function visibleMembers(room: ChatRoomRow): RoomMember[] {
  return room.members
    .filter((m) => m.alias !== INVIS && !(m.lock !== 'Off' && m.close))
    .map((m) => ({ name: m.alias ?? mock.users[m.user_id] ?? '?', color: m.color, mine: m.user_id === mock.me.id }))
}

/**
 * The post limit in effect for you in this room, or null (the usual case).
 * Room-wide: Chat_rooms.max_post (the main site shows it as "RPL"). Per player:
 * Chat_users.max_post. Neither blocks posting on the main site, so the app only shows it.
 */
function postLimit(room: ChatRoomRow, row: ChatUserRow): PostLimit | null {
  if (room.max_post != null) return { scope: 'room', max: room.max_post, remaining: Math.max(0, room.remaining_post ?? 0) }
  if (row.max_post != null) return { scope: 'you', max: row.max_post, remaining: Math.max(0, row.remaining_post ?? 0) }
  return null
}

/** A room as the app receives it. Built field by field so nothing extra slips out. */
function roomSummary(room: ChatRoomRow, row: ChatUserRow): ChatRoom {
  const messages = visibleMessages(room, row)
  const last = messages.at(-1) ?? null
  const members = visibleMembers(room)
  return {
    id: room.id,
    game_id: room.game_id,
    game_title: room.game_title,
    name: room.name,
    members,
    my_alias: row.alias && row.alias !== INVIS ? row.alias : null,
    masked: room.members.some((m) => m.alias && m.alias !== INVIS),
    last_view: row.last_view,
    ...postPermission(room),
    post_limit: postLimit(room, row),
    unread_count: messages.filter((m) => !row.last_view || m.post_time > row.last_view).length,
    last_message: last && messageOut(room, last),
  }
}

// --- Login ----------------------------------------------------------------
// The fake server keeps its "session cookie" in browser storage: localStorage when
// you tick "Keep me logged in" (survives closing the browser), sessionStorage when
// you don't (ends with the browser session), like the real cookie's expiry.

const SESSION_KEY = 'cassy-mock-session'
const sessionUserId = (): number | null => {
  const v = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY)
  return v === null ? null : Number(v)
}

let onLoggedOut: () => void = () => {}
/** Called whenever the server says you're not logged in (e.g. your login expired). */
export function setLoggedOutHandler(fn: () => void) {
  onLoggedOut = fn
}

/** What the server answers when you're not logged in. */
const loggedOut = () => {
  onLoggedOut()
  return Promise.reject(new ApiError(401, 'logged_out', 'Please log in'))
}
/** Every data call starts with this check, like the API's bootstrap. */
const notLoggedIn = (): boolean => sessionUserId() !== mock.me.id

/**
 * Log in with the site's rules (accesscontrol.php): same answer for an unknown
 * user and a wrong password, so nobody can probe which user names exist.
 */
export function login({ name, password, remember }: LoginRequest): Promise<Me> {
  const user = mock.accounts.find((a) => a.name.toLowerCase() === name.trim().toLowerCase())
  if (!user || user.password !== password) {
    return new Promise((_, reject) =>
      setTimeout(() => reject(new ApiError(401, 'bad_credentials', "That user name and password don't match.")), LATENCY_MS),
    )
  }
  if (user.level === '0') {
    return Promise.reject(new ApiError(403, 'blocked', 'This user has been blocked from the Cassandra site.'))
  }
  ;(remember ? localStorage : sessionStorage).setItem(SESSION_KEY, String(user.id))
  return respond({ id: user.id, name: user.name })
}

/** Same as the site's /logout.php: ends the session and clears the login cookies. */
export function logout(): Promise<{ ok: true }> {
  localStorage.removeItem(SESSION_KEY)
  sessionStorage.removeItem(SESSION_KEY)
  return respond({ ok: true })
}

export function getMe(): Promise<Me> {
  if (notLoggedIn()) return loggedOut()
  return respond(mock.me)
}

/** Games In Progress where the logged-in player is alive. */
export function getActiveGames(): Promise<Game[]> {
  if (notLoggedIn()) return loggedOut()
  return respond(mock.games.map((g) => ({ ...g, action_status: actionStatus(g.id) })))
}

/** Games in Sign-up status. */
export function getSignups(): Promise<Signup[]> {
  if (notLoggedIn()) return loggedOut()
  return respond(mock.signups)
}

/** Rooms the player is in, each with unread_count and last_message. */
export function getChatRooms(): Promise<ChatRoom[]> {
  if (notLoggedIn()) return loggedOut()
  const rooms: ChatRoom[] = []
  for (const room of mock.chatRooms) {
    const row = myRow(room)
    if (row) rooms.push(roomSummary(room, row))
  }
  return respond(rooms)
}

export function getChatMessages(roomId: number): Promise<ChatMessage[]> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return Promise.reject(new Error('You are not in this room'))
  const { room, row } = found
  return respond(visibleMessages(room, row).map((m) => messageOut(room, m)))
}

/** Sets your Chat_users.last_view to now. */
export function markChatRead(roomId: number): Promise<{ ok: true }> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return Promise.reject(new Error('You are not in this room'))
  found.row.last_view = nowIso()
  return respond({ ok: true })
}

export function sendChatMessage(roomId: number, text: string): Promise<SendResult> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return Promise.reject(new Error('You are not in this room'))
  const { room, row } = found
  if (!postPermission(room).can_post) return Promise.reject(new Error('You cannot post in this room'))

  // Like get_game_chat.php: the markers become HTML when the message is sent (chat_markup).
  const stored: MessageRow = { id: Date.now(), room_id: roomId, user_id: mock.me.id, message: chatMarkup(text), post_time: nowIso() }
  mock.chatMessages.push(stored)
  row.last_view = stored.post_time
  // Same as get_game_chat.php: count down any limits that are set, never block.
  if (room.max_post != null) room.remaining_post = (room.remaining_post ?? room.max_post) - 1
  if (row.max_post != null) row.remaining_post = (row.remaining_post ?? row.max_post) - 1
  return respond({ message: messageOut(room, stored), post_limit: postLimit(room, row) })
}

// --- Game actions --------------------------------------------------------

const MOD_CHAT = /^Mod chat -/i

function currentOrders(ga: GameActionsRow, day: number): Order[] {
  // Latest order per action for today; a cancelled latest order means none.
  const today = ga.history.find((h) => h.day === day)?.orders ?? []
  const latest = new Map<string, Order>()
  for (const o of today) if (!latest.has(o.desc)) latest.set(o.desc, o)
  return [...latest.values()].filter((o) => !o.cancelled)
}

function actionStatus(gameId: number): ActionStatus | null {
  const ga = mock.gameActions[gameId]
  const game = mock.games.find((g) => g.id === gameId)
  if (!ga || !game) return null
  return {
    has_actions: ga.actions.length > 0,
    submitted: currentOrders(ga, game.day).length > 0,
    locked: ga.locked,
  }
}

function actionsSnapshot(gameId: number): GameActions | null {
  const ga = mock.gameActions[gameId]
  const game = mock.games.find((g) => g.id === gameId)
  if (!ga || !game) return null

  let targets: Target[] = []
  if (ga.target_type !== 'none') {
    targets = ga.players
      .filter((p) =>
        ga.target_type === 'alive' ? p.status === 'Living' : ga.target_type === 'dead' ? p.status === 'Dead' : true,
      )
      .map((p) => ({ ...p, me: p.id === mock.me.id }))
    if (ga.target_type === 'dead' && game.phase === 'day') {
      targets = [{ id: 0, name: "Today's daykill victim", status: 'Daykill', me: false }, ...targets]
    }
  }

  // Rooms an order can be posted to: unlocked rooms in this game.
  const rooms = mock.chatRooms
    .filter((r) => r.game_id === gameId && postPermission(r).can_post)
    .map((r) => ({ id: r.id, name: r.name, default: MOD_CHAT.test(r.name) }))

  return {
    game_id: gameId,
    game_title: game.title,
    day: game.day,
    phase: game.phase,
    actions: ga.actions,
    target_type: ga.target_type,
    text: ga.text,
    group: ga.group,
    locked: ga.locked,
    targets,
    rooms,
    current: currentOrders(ga, game.day),
    history: ga.history,
  }
}

/** Both halves of an action result; only called once the game is known to exist. */
function actionState(gameId: number): Omit<ActionResult, 'posted'> {
  const actions = actionsSnapshot(gameId)
  const status = actionStatus(gameId)
  if (!actions || !status) throw new Error('You are not playing in this game')
  return { actions, status }
}

/** What the player may do in this game right now, with current orders and history. */
export function getGameActions(gameId: number): Promise<GameActions> {
  if (notLoggedIn()) return loggedOut()
  const snap = actionsSnapshot(gameId)
  return snap ? respond(snap) : Promise.reject(new Error('You are not playing in this game'))
}

/**
 * Submit (or cancel) an order, like game_action.php: records a Game_order and posts
 * "<desc> <target> <text>" to each chosen room. Returns the new state and the posts.
 */
export function submitGameAction(
  gameId: number,
  { desc, target_id = null, text = '', room_ids = [], cancel = false }: OrderRequest,
): Promise<ActionResult> {
  if (notLoggedIn()) return loggedOut()
  const ga = mock.gameActions[gameId]
  const game = mock.games.find((g) => g.id === gameId)
  if (!ga || !game) return Promise.reject(new Error('You are not playing in this game'))
  if (ga.locked) return Promise.reject(new Error('Your actions are locked. Unlock them to make changes.'))
  if (!ga.actions.includes(desc)) return Promise.reject(new Error('That action is not available to you'))
  if (game.phase === 'night' && target_id === 0) {
    return Promise.reject(new Error("It's night now: choose the player by name, not \"Today's daykill victim\"."))
  }

  let target = ''
  if (cancel) {
    target = currentOrders(ga, game.day).find((o) => o.desc === desc)?.target ?? ''
  } else if (ga.target_type !== 'none') {
    if (target_id === null) return Promise.reject(new Error('Choose a target'))
    target = target_id === 0 ? 'Daykill Victim' : (ga.players.find((p) => p.id === target_id)?.name ?? '')
  }

  const now = nowIso()
  const entry: Order = { player: mock.me.name, desc, target, text, cancelled: cancel, at: now }
  let day = ga.history.find((h) => h.day === game.day)
  if (!day) ga.history.unshift((day = { day: game.day, orders: [] }))
  day.orders.unshift(entry)

  // Post only to rooms in this game where you may post.
  const message = [desc, target, text].filter(Boolean).join(' ') + (cancel ? ' canceled' : '')
  const posted: ChatMessage[] = []
  for (const room_id of room_ids) {
    const found = roomForMe(room_id)
    if (!found || found.room.game_id !== gameId || !postPermission(found.room).can_post) continue
    const stored: MessageRow = {
      id: Date.now() + room_id,
      room_id,
      user_id: mock.me.id,
      message,
      post_time: now,
      action: { desc, target, text, cancelled: cancel },
    }
    mock.chatMessages.push(stored)
    found.row.last_view = now
    posted.push(messageOut(found.room, stored))
  }

  return respond({ ...actionState(gameId), posted })
}

/** Lock (ready for dawn) or unlock the player's actions. */
export function setGameActionLock(gameId: number, locked: boolean): Promise<ActionResult> {
  if (notLoggedIn()) return loggedOut()
  const ga = mock.gameActions[gameId]
  if (!ga) return Promise.reject(new Error('You are not playing in this game'))
  ga.locked = locked
  return respond(actionState(gameId))
}
