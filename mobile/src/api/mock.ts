// The mock data source (npm run dev): the same functions as api/http.ts, served
// from fake data in memory for design work. It follows the server's rules and
// answers (werewolf/api/), so screens behave the same on either. Never in a build.

import * as mock from '@/mock/data'
import { avatars } from '@/mock/avatars'
import { ApiError } from './errors'
import { chatMarkup } from '@/lib/chatFormat'
import { CHAT_PAGE_SIZE } from './constants'
import type { ChatRoomRow, ChatUserRow, GameActionsRow, MessageRow } from '@/mock/data'
import type {
  ActionResult,
  ActionStatus,
  CannotPostReason,
  ChatMessage,
  ChatPhase,
  ChatRoom,
  ChatUpdates,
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

/** Your read window (chat_window_messages): from `open` to `close` (or now), both included. */
function inWindow(row: ChatUserRow, m: MessageRow): boolean {
  return m.post_time >= row.open && m.post_time <= (row.close ?? nowIso())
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
  if (userId === mock.CASSY_USER_ID) return { from: 'cassy', author: { name: 'Cassandra', color: null, avatar: null } }
  const row = room.members.find((m) => m.user_id === userId)
  const name = row?.alias === INVIS ? null : (row?.alias ?? mock.users[userId] ?? null)
  return {
    from: userId === mock.me.id ? 'me' : 'player',
    // The avatar only with the poster's own name: never under an alias or hidden.
    author: { name, color: row?.color ?? null, avatar: row && !row.alias ? (avatars[userId] ?? null) : null },
  }
}

/** A message as the app receives it: no user_id. */
function messageOut(room: ChatRoomRow, m: MessageRow): ChatMessage {
  return {
    id: m.id,
    room_id: m.room_id,
    post_time: m.post_time,
    message: m.message,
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
 * Chat_users.max_post. At 0 the room (or your place in it) locks, as the database does.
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

/** A refusal as the API sends it: 403 forbidden, with a finer reason. */
const refuse = (message: string, detail: string | null = null) =>
  Promise.reject(new ApiError(403, 'forbidden', message, detail))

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
  return respond({ id: user.id, name: user.name, avatar: avatars[user.id] ?? null })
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

/** When each phase of the room's game began, oldest first. */
export function getChatPhases(roomId: number): Promise<ChatPhase[]> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return refuse("You can't read that room.")
  return respond(mock.gamePhases[found.room.game_id] ?? [])
}

/** The newest page of messages, or the page before message `before`; oldest first. */
export function getChatMessages(roomId: number, before?: number): Promise<ChatMessage[]> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return refuse("You can't read that room.")
  const { room, row } = found
  const list = visibleMessages(room, row).filter((m) => before === undefined || m.id < before)
  return respond(list.slice(-CHAT_PAGE_SIZE).map((m) => messageOut(room, m)))
}

/** Message ids count up across all rooms, as on the server. */
const nextMessageId = () => mock.chatMessages.reduce((max, m) => Math.max(max, m.id), 0) + 1

// Other players chatting, so live updates can be seen in npm run dev: every 20
// seconds someone else posts in one of your rooms (taking turns), the next time
// the app asks for updates.
const CHATTER = ['Anyone awake?', 'I have a theory about yesterday…', 'Vote incoming.', 'Hmm.', 'Who has a claim?', 'Not me!']
const CHATTER_EVERY_MS = 20 * 1000
let chatterAt = Date.now()
let chatterTurn = 0
function mockChatter() {
  if (Date.now() - chatterAt < CHATTER_EVERY_MS) return
  chatterAt = Date.now()
  // Rooms you can still read new posts in (open, and your window not closed).
  const rooms = mock.chatRooms.filter((r) => r.lock === 'Off' && myRow(r) && !myRow(r)?.close)
  const turn = chatterTurn++
  const room = rooms[turn % rooms.length]
  const other = room?.members.find((m) => m.user_id !== mock.me.id && m.alias !== INVIS && !m.close)
  if (!room || !other) return
  const message = CHATTER[turn % CHATTER.length] ?? 'Hmm.'
  mock.chatMessages.push({ id: nextMessageId(), room_id: room.id, user_id: other.user_id, message, post_time: nowIso() })
}

/** New messages in your rooms since `after`, like api/chat_updates.php. */
export function getChatUpdates(after: number): Promise<ChatUpdates> {
  if (notLoggedIn()) return loggedOut()
  mockChatter()
  const askedAt = nowIso()
  const mine = mock.chatRooms.flatMap((room) => {
    const row = myRow(room)
    return row ? [{ room, row }] : []
  })
  const all = mine.flatMap(({ room }) => mock.chatMessages.filter((m) => m.room_id === room.id))
  const maxId = (list: { id: number }[], from: number) => list.reduce((max, m) => Math.max(max, m.id), from)
  if (after === 0) return respond({ latest_id: maxId(all, 0), messages: [], more: false })
  // Up to the moment of asking only, as the server does: a later message waits for the next ask.
  const fresh = all.filter((m) => m.id > after && m.post_time <= askedAt)
  if (fresh.length > 200) return respond({ latest_id: maxId(fresh, after), messages: [], more: true })
  const messages = mine
    .flatMap(({ room, row }) => visibleMessages(room, row).filter((m) => m.id > after).map((m) => messageOut(room, m)))
    .sort((a, b) => a.id - b.id)
  return respond({ latest_id: maxId(messages, maxId(fresh, after)), messages, more: false })
}

/** Sets your Chat_users.last_view to now. */
export function markChatRead(roomId: number): Promise<{ ok: true }> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return refuse("You can't read that room.")
  found.row.last_view = nowIso()
  return respond({ ok: true })
}

export function sendChatMessage(roomId: number, text: string): Promise<SendResult> {
  if (notLoggedIn()) return loggedOut()
  const found = roomForMe(roomId)
  if (!found) return refuse("You can't read that room.")
  const { room, row } = found
  const permission = postPermission(room)
  if (!permission.can_post) return refuse("You can't post in this room.", permission.cannot_post_reason)

  // Like get_game_chat.php: the markers become HTML when the message is sent (chat_markup).
  const stored: MessageRow = { id: nextMessageId(), room_id: roomId, user_id: mock.me.id, message: chatMarkup(text), post_time: nowIso() }
  mock.chatMessages.push(stored)
  row.last_view = stored.post_time
  // Same as get_game_chat.php: count down any limits that are set; at 0 the room or
  // your place in it locks (the database's Chat_rooms_bu / Chat_users_bu triggers).
  if (room.max_post != null) {
    room.remaining_post = (room.remaining_post ?? room.max_post) - 1
    if (room.remaining_post <= 0) room.lock = 'On'
  }
  if (row.max_post != null) {
    row.remaining_post = (row.remaining_post ?? row.max_post) - 1
    if (row.remaining_post <= 0) row.lock = 'On'
  }
  return respond({ message: messageOut(room, stored), post_limit: postLimit(room, row) })
}

// --- Game actions --------------------------------------------------------

const MOD_CHAT = /Mod chat -/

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
  // Actions compare as the server keys them: case and trailing spaces ignored.
  const key = (desc: string) => desc.trimEnd().toLowerCase()
  const actions = new Set(ga.actions.map(key))
  const current = currentOrders(ga, game.day)
  const ordered = new Set(current.map((o) => key(o.desc)))
  return {
    has_actions: actions.size > 0,
    submitted: current.length > 0,
    locked: ga.locked,
    action_count: actions.size,
    order_count: [...actions].filter((a) => ordered.has(a)).length,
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
      targets = [{ id: 0, name: "Today's Daykill Victim", status: 'Daykill', me: false }, ...targets]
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
    alive: ga.alive ?? true,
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
  if (!actions || !status) throw new ApiError(403, 'forbidden', 'Only a player in this game can send orders while it is in progress.')
  return { actions, status }
}

/** What the player may do in this game right now, with current orders and history. */
export function getGameActions(gameId: number): Promise<GameActions> {
  if (notLoggedIn()) return loggedOut()
  const snap = actionsSnapshot(gameId)
  return snap ? respond(snap) : refuse('Only a player in this game can send orders while it is in progress.')
}

/**
 * Submit or cancel an order, like game_action.php (php/game_orders.php): records it
 * and posts "<b>Kill Maple note</b>" (or "<b>Canceled Kill Maple note</b>") to each
 * chosen room. A cancel names the action and cancels its order that counts today.
 */
export function submitGameAction(
  gameId: number,
  { desc, target_id = null, text = '', room_ids = [], cancel = false }: OrderRequest,
): Promise<ActionResult> {
  if (notLoggedIn()) return loggedOut()
  const ga = mock.gameActions[gameId]
  const game = mock.games.find((g) => g.id === gameId)
  if (!ga || !game) return refuse('Only a player in this game can send orders while it is in progress.')
  if (ga.alive === false) return refuse("Dead players can't send game orders.", 'dead')
  if (ga.locked) return refuse('Your game actions are locked. Unlock them to make changes.', 'locked')
  if (!ga.actions.includes(desc)) return refuse("That action isn't one of yours.", 'bad_action')

  let target = ''
  if (cancel) {
    const order = currentOrders(ga, game.day).find((o) => o.desc === desc)
    if (!order) return refuse('There is no order for that action to cancel today.', 'nothing_to_cancel')
    target = order.target
    text = order.text
  } else {
    const targets = actionsSnapshot(gameId)?.targets ?? []
    if (target_id === 0 && game.phase === 'night') {
      return refuse("Please input the players name now that the game is in night phase rather than the generic 'Daykill Victim' as your target", 'daykill_at_night')
    }
    if (target_id === null && targets.length) return refuse('Choose a target.', 'target_required')
    if (target_id !== null) {
      const t = targets.find((x) => x.id === target_id)
      if (!t) return refuse("That player can't be the target of this action.", 'bad_target')
      target = t.id === 0 ? 'Daykill Victim' : t.name
    }
    if (text && !ga.text) return refuse("This action doesn't take a note.", 'bad_text')
  }
  const rooms = actionsSnapshot(gameId)?.rooms ?? []
  if (room_ids.some((id) => !rooms.some((r) => r.id === id))) return refuse("Orders can't be posted to that room.", 'bad_room')

  const now = nowIso()
  const entry: Order = { player: mock.me.name, desc, target, text, cancelled: cancel, at: now }
  let day = ga.history.find((h) => h.day === game.day)
  if (!day) ga.history.unshift((day = { day: game.day, orders: [] }))
  day.orders.unshift(entry)

  const order = [desc, target, text].filter(Boolean).join(' ')
  const message = `<b>${cancel ? `Canceled ${order}` : `${order} `}</b>`
  const posted: ChatMessage[] = []
  for (const room_id of room_ids) {
    const found = roomForMe(room_id)
    if (!found) continue
    const stored: MessageRow = { id: nextMessageId(), room_id, user_id: mock.me.id, message, post_time: now }
    mock.chatMessages.push(stored)
    posted.push(messageOut(found.room, stored))
  }

  return respond({ ...actionState(gameId), posted })
}

/** Lock (ready for dawn) or unlock the player's actions. */
export function setGameActionLock(gameId: number, locked: boolean): Promise<ActionResult> {
  if (notLoggedIn()) return loggedOut()
  const ga = mock.gameActions[gameId]
  if (!ga) return refuse('Only a player in this game can send orders while it is in progress.')
  if (locked && ga.alive === false) return refuse("Dead players can't send game orders.", 'dead')
  ga.locked = locked
  return respond(actionState(gameId))
}
