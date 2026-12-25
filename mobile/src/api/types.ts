// What the server sends the app: the contract for the phase-2 PHP JSON API.
//
// These shapes are deliberately narrow. Chat data carries no user ids and no
// real names behind aliases: if a field isn't here, the app can't use it, and
// the server must not send it. See "Phase 2 rule" in the README.

/** ISO 8601 timestamp, e.g. "2026-12-12T17:52:49.810Z". */
export type IsoTime = string

/** The logged-in user. */
export interface Me {
  id: number
  name: string
  /** Your BGG avatar, as a URL on our own site (/avatars/...), or null when you have none. */
  avatar: string | null
}

// --- Login ----------------------------------------------------------------

/** What the login form sends. */
export interface LoginRequest {
  name: string
  password: string
  /** "Keep me logged in": a lasting cookie instead of one that ends with the browser session. */
  remember: boolean
}

/**
 * Why a call failed: the API's {"error": ...} (it never answers with the site's HTML
 * pages), or 'network' when the server couldn't be reached.
 *   401 logged_out / bad_credentials / blocked; 403 forbidden / blocked;
 *   400 bad_request; 405 method_not_allowed; 429 throttled (too many failed logins);
 *   500 server_error.
 */
export type ApiErrorReason =
  | 'logged_out'
  | 'bad_credentials'
  | 'blocked'
  | 'forbidden'
  | 'bad_request'
  | 'method_not_allowed'
  | 'throttled'
  | 'server_error'
  | 'network'

// --- Games --------------------------------------------------------------

/** Games.auto_vt: how a tie for the vote lead is broken. */
export type AutoVt = 'lhlv' | 'lhv' | 'No'

/** One vote for a player in the tally. */
export interface Vote {
  voter: string
  /** The vote's sequence number in the day (lower = cast earlier). */
  vote_count: number
  unvoted: boolean
  /** Locked by a nightfall vote: it can't be changed, but it still counts. */
  nightfall: boolean
}

/** A player and the votes for them today. */
export interface TallyRow {
  /** Player voted for, or "nightfall". */
  votee: string
  votes: Vote[]
}

/** Your game-action state in a game, for the chip on the game card. */
export interface ActionStatus {
  has_actions: boolean
  /** Any order counts today. */
  submitted: boolean
  locked: boolean
  /** How many actions you have. */
  action_count: number
  /** How many of them have an order that counts today (yours or your group's). */
  order_count: number
}

/** A game In Progress where you are alive (a sub-thread counts while its parent runs). */
export interface Game {
  id: number
  /** The game's number; a sub-thread shows its parent's. Null before it has one. */
  number: number | null
  title: string
  /** For a sub-thread, the title of the game it belongs to. */
  parent_title: string | null
  /** BoardGameGeek thread; the card opens https://boardgamegeek.com/thread/<id>/new */
  thread_id: number
  moderators: string[]
  phase: 'day' | 'night'
  day: number
  /** The next dusk by day, the next dawn by night; null when the game has no deadline set. */
  next_deadline: IsoTime | null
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
  /** When the game last filled up (the stale rule uses it). Null when it isn't full. */
  full_since: IsoTime | null
  complex: string
  i_am_in: boolean
  /** Run by automod. Automod games never go stale (the front page keeps them). */
  automod: boolean
  /** Standard games have a daily dusk and dawn; Fast games have day and night lengths. */
  deadline_speed: 'Standard' | 'Fast'
  /** Standard: the first dusk and dawn (on the start date, or today when it starts when
   *  full). The app shows them in BGG time; the date picks CST or CDT. Null if not set. */
  dusk: IsoTime | null
  dawn: IsoTime | null
  /** Fast: how long a day and a night last, in minutes. Null if not set. */
  day_minutes: number | null
  night_minutes: number | null
}

// --- Chat ---------------------------------------------------------------

/**
 * When one phase of a game began: Day 3 begins at the 3rd dawn, Night 3 at the dusk
 * that ends Day 3. From the moderator's dawn or dusk post (Game_day_log).
 */
export interface ChatPhase {
  phase: 'day' | 'night'
  day: number
  started_at: IsoTime
}

/** One chat message, as the app may see it. */
export interface ChatMessage {
  id: number
  room_id: number
  post_time: IsoTime
  /** As stored on the main site: a little HTML (ChatText shows it safely). Game orders arrive as bold text. */
  message: string
  /** Who posted, without saying which user: you, another player, or Cassy. */
  from: 'me' | 'player' | 'cassy'
  author: {
    /** Alias when the poster has one, else their name. null for a hidden member. */
    name: string | null
    color: string | null
    /**
     * Their BGG avatar (/avatars/...). Only for posters shown by their own name:
     * null under an alias or for a hidden member, so a picture never gives away who
     * is behind an alias. Also null when they have no BGG avatar.
     */
    avatar: string | null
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

/**
 * A post limit in effect for you. Rare. Each post counts it down; at 0 the server
 * locks the room (or your place in it), and posting is refused.
 */
export interface PostLimit {
  scope: 'room' | 'you'
  max: number
  remaining: number
}

/** What's new in your rooms since a message id (api/chat_updates.php). */
export interface ChatUpdates {
  /** Ask from this id next time. */
  latest_id: number
  /** New messages in all your rooms, oldest first. */
  messages: ChatMessage[]
  /** Too many to send (a long time away): reload the rooms instead. */
  more: boolean
}

/** A chat room you are in, with its members and your own alias. */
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

/** The answer to a sent chat message: the stored message and your posts left. */
export interface SendResult {
  message: ChatMessage
  post_limit: PostLimit | null
}

// --- Game actions (orders) ----------------------------------------------

/** Players.game_action: who an action can target. */
export type TargetType = 'none' | 'alive' | 'dead' | 'all'

/** One game order, or a cancel of one (the field names mirror the old PHP API). */
export interface Order {
  player: string
  desc: string
  target: string
  text: string
  cancelled: boolean
  at: IsoTime
}

/** A game day's orders. */
export interface OrderDay {
  day: number
  /** Newest first. */
  orders: Order[]
}

/** A player an action may target. */
export interface Target {
  /** 0 = "Today's Daykill Victim". */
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
  /** Dead players see their history but can't send orders or lock. */
  alive: boolean
  targets: Target[]
  rooms: PostRoom[]
  current: Order[]
  history: OrderDay[]
}

/**
 * An order to send. A cancel names only the action (desc): the server cancels the
 * order for it that counts today, and the post repeats that order's target and note.
 */
export interface OrderRequest {
  desc: string
  target_id?: number | null
  text?: string
  room_ids?: number[]
  cancel?: boolean
}

/** The answer to an order: your actions as they are now and the order's status. */
export interface ActionResult {
  actions: GameActions
  status: ActionStatus
  /** Status posts made in rooms you ticked. */
  posted?: ChatMessage[]
}
