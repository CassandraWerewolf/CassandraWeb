// What the server sends the app: the contract for the phase-2 PHP JSON API.
//
// These shapes are deliberately narrow. Chat data carries no user ids and no
// real names behind aliases: if a field isn't here, the app can't use it, and
// the server must not send it. See "Phase 2 rule" in the README.

/** ISO 8601 timestamp, e.g. "2026-12-12T17:52:49.810Z". */
export type IsoTime = string

export interface Me {
  id: number
  name: string
}

// --- Login ----------------------------------------------------------------

export interface LoginRequest {
  name: string
  password: string
  /** "Keep me logged in": a lasting cookie instead of one that ends with the browser session. */
  remember: boolean
}

/**
 * Why a call was refused. The API answers 401 (not logged in / wrong login) or 403
 * (blocked, or not allowed) with one of these, never the site's HTML pages.
 */
export type ApiErrorReason = 'logged_out' | 'bad_credentials' | 'blocked' | 'forbidden'

// --- Games --------------------------------------------------------------

/** Games.auto_vt: how a tie for the vote lead is broken. */
export type AutoVt = 'lhlv' | 'lhv' | 'No'

export interface Vote {
  voter: string
  /** The vote's sequence number in the day (lower = cast earlier). */
  vote_count: number
  unvoted: boolean
}

export interface TallyRow {
  /** Player voted for, or "nightfall". */
  votee: string
  votes: Vote[]
}

/** Your game-action state in a game, for the chip on the game card. */
export interface ActionStatus {
  has_actions: boolean
  submitted: boolean
  locked: boolean
}

/** A game In Progress where you are alive. */
export interface Game {
  id: number
  number: number
  title: string
  /** BoardGameGeek thread; the card opens https://boardgamegeek.com/thread/<id>/new */
  thread_id: number
  moderators: string[]
  phase: 'day' | 'night'
  day: number
  next_dusk: IsoTime
  auto_vt: AutoVt
  tally: TallyRow[]
  action_status: ActionStatus | null
}

/** A game in Sign-up status. */
export interface Signup {
  id: number
  thread_id: number
  title: string
  moderators: string[]
  signed: number
  max_players: number | null
  start_date: IsoTime | null
  /** Starts when full. */
  swf: boolean
  complex: string
  i_am_in: boolean
}

// --- Chat ---------------------------------------------------------------

/** A game action posted to a room, sent as parts (the main site stores HTML). */
export interface ChatAction {
  desc: string
  target: string
  text: string
  cancelled: boolean
}

export interface ChatMessage {
  id: number
  room_id: number
  post_time: IsoTime
  message: string
  action: ChatAction | null
  /** Who posted, without saying which user: you, another player, or Cassy. */
  from: 'me' | 'player' | 'cassy'
  author: {
    /** Alias when the poster has one, else their name. null for a hidden member. */
    name: string | null
    color: string | null
  }
}

/** A member the main site lists: hidden members and players who left are not sent. */
export interface RoomMember {
  name: string
  color: string
  mine: boolean
}

/** Why you can't post (chat_user_can_post on the main site). */
export type CannotPostReason =
  | 'not_member'
  | 'room_locked'
  | 'you_locked'
  | 'window_closed'
  | 'game_finished'
  | 'game_not_started'

/** A post limit in effect for you. Rare; shown only, never enforced. */
export interface PostLimit {
  scope: 'room' | 'you'
  max: number
  remaining: number
}

export interface ChatRoom {
  id: number
  game_id: number
  game_title: string
  name: string
  members: RoomMember[]
  my_alias: string | null
  /** Members post under aliases. */
  masked: boolean
  last_view: IsoTime | null
  can_post: boolean
  cannot_post_reason: CannotPostReason | null
  post_limit: PostLimit | null
  /** Unread messages inside your read window. */
  unread_count: number
  last_message: ChatMessage | null
}

export interface SendResult {
  message: ChatMessage
  post_limit: PostLimit | null
}

// --- Game actions (orders) ----------------------------------------------

/** Players.game_action: who an action can target. */
export type TargetType = 'none' | 'alive' | 'dead' | 'all'

export interface Order {
  player: string
  desc: string
  target: string
  text: string
  cancelled: boolean
  at: IsoTime
}

export interface OrderDay {
  day: number
  /** Newest first. */
  orders: Order[]
}

export interface Target {
  /** 0 = "Today's daykill victim". */
  id: number
  name: string
  status: 'Living' | 'Dead' | 'Daykill'
  me: boolean
}

/** A room an order can be posted to. */
export interface PostRoom {
  id: number
  name: string
  /** Ticked by default ("Mod chat -" rooms, as on the main site). */
  default: boolean
}

/** What you may do in a game right now, with current orders and history. */
export interface GameActions {
  game_id: number
  game_title: string
  day: number
  phase: 'day' | 'night'
  /** Players.ga_desc split on commas. Empty = no actions, but locking still matters. */
  actions: string[]
  target_type: TargetType
  /** Free-text note box (Players.ga_text). */
  text: boolean
  /** Players.ga_group: the latest order from anyone in the group counts. */
  group: string | null
  locked: boolean
  targets: Target[]
  rooms: PostRoom[]
  current: Order[]
  history: OrderDay[]
}

export interface OrderRequest {
  desc: string
  target_id?: number | null
  text?: string
  room_ids?: number[]
  cancel?: boolean
}

export interface ActionResult {
  actions: GameActions
  status: ActionStatus
  /** Status posts made in rooms you ticked. */
  posted?: ChatMessage[]
}
