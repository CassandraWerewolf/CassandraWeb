// The real data source: the main site's JSON API (werewolf/api/), on the same site
// as the app (/api/... beside /m/). The same functions as api/mock.ts.
//
// The server decides everything: who you are (the site's login cookie, sent by the
// browser), what you may see and do (the main site's permission checks). Writes
// carry "X-Cassy-Request: 1", which the API requires as its CSRF check.

import { ApiError } from './errors'
import type {
  ActionResult,
  ApiErrorReason,
  ChatMessage,
  ChatPhase,
  ChatRoom,
  ChatUpdates,
  Game,
  GameActions,
  LoginRequest,
  Me,
  OrderRequest,
  SendResult,
  Signup,
} from './types'

const API = '/api/'

/** What to do when the server says you're not logged in (set by setLoggedOutHandler). */
let onLoggedOut: () => void = () => {}
/** Called whenever the server says you're not logged in (e.g. your login expired). */
export function setLoggedOutHandler(fn: () => void) {
  onLoggedOut = fn
}

type Method = 'GET' | 'POST' | 'PUT'

/** Call the API and return its JSON, or throw an ApiError. */
async function call<T>(method: Method, path: string, body?: object): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (method !== 'GET') headers['X-Cassy-Request'] = '1'
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res: Response
  try {
    res = await fetch(API + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new ApiError(0, 'network', "Couldn't reach Cassandra. Check your connection and try again.")
  }

  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    // Not JSON: a proxy or server error page. Handled below by the status.
  }
  if (res.ok) return data as T

  const err = (data ?? {}) as { error?: ApiErrorReason; message?: string; reason?: string }
  const reason: ApiErrorReason = err.error ?? (res.status === 401 ? 'logged_out' : 'server_error')
  // Logged out, or blocked after logging in: the server has ended the login.
  if (res.status === 401 && (reason === 'logged_out' || reason === 'blocked')) onLoggedOut()
  throw new ApiError(
    res.status,
    reason,
    err.message ?? `Something went wrong (${res.status}). Please try again.`,
    err.reason ?? null,
  )
}

/** A query string from the parameters that are set. */
const query = (params: Record<string, number | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${v}`)
    .join('&')

// --- Login ----------------------------------------------------------------

/** The site's login: the same answer for an unknown user and a wrong password. */
export function login(request: LoginRequest): Promise<Me> {
  return call('POST', 'login.php', request)
}

/** Logs out here and on the main site (one login cookie). */
export function logout(): Promise<{ ok: true }> {
  return call('POST', 'logout.php')
}

/** Who is logged in (GET me.php). */
export function getMe(): Promise<Me> {
  return call('GET', 'me.php')
}

// --- Games ------------------------------------------------------------------

/** Games In Progress where you hold a living seat. */
export function getActiveGames(): Promise<Game[]> {
  return call('GET', 'games.php')
}

/** Games in Sign-up status. */
export function getSignups(): Promise<Signup[]> {
  return call('GET', 'signups.php')
}

// --- Chat -------------------------------------------------------------------

/** Your rooms in games In Progress (and, for a moderator, all the game's rooms). */
export function getChatRooms(): Promise<ChatRoom[]> {
  return call('GET', 'chat_rooms.php')
}

/** When each phase of the room's game began, oldest first. */
export function getChatPhases(roomId: number): Promise<ChatPhase[]> {
  return call('GET', `chat_phases.php?${query({ room_id: roomId })}`)
}

/** The newest page of messages, or the page before message `before`; oldest first. */
export function getChatMessages(roomId: number, before?: number): Promise<ChatMessage[]> {
  return call('GET', `chat_messages.php?${query({ room_id: roomId, before })}`)
}

/**
 * New messages in all your rooms since message `after` (0 = just tell me where to
 * start). Read-only: marking a room read is markChatRead.
 */
export function getChatUpdates(after: number): Promise<ChatUpdates> {
  return call('GET', `chat_updates.php?${query({ after })}`)
}

/** Sets your last view to now (or to when your window closed). */
export function markChatRead(roomId: number): Promise<{ ok: true }> {
  return call('PUT', 'chat_read.php', { room_id: roomId })
}

/** Posts a message; the server turns **bold** and the like into HTML, as the chat page does. */
export function sendChatMessage(roomId: number, text: string): Promise<SendResult> {
  return call('POST', 'chat_send.php', { room_id: roomId, text })
}

// --- Game actions -------------------------------------------------------------

/** Your actions in a game: their targets, your orders and the order history (GET game_actions.php). */
export function getGameActions(gameId: number): Promise<GameActions> {
  return call('GET', `game_actions.php?${query({ game_id: gameId })}`)
}

/** Submits an order, or cancels one by naming its action (cancel: true). */
export function submitGameAction(gameId: number, order: OrderRequest): Promise<ActionResult> {
  return call('POST', 'game_actions.php', { game_id: gameId, ...order })
}

/** Lock (ready for dawn) or unlock your orders. */
export function setGameActionLock(gameId: number, locked: boolean): Promise<ActionResult> {
  return call('PUT', 'game_actions.php', { game_id: gameId, locked })
}
