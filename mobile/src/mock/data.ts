// Fake data for the mockups. Shapes match what the phase-2 JSON API should return.
// Times are relative to page load so countdowns and "unread" always look realistic.

import type { Game, IsoTime, Me, Signup, TallyRow, TargetType } from '@/api/types'
import { avatars } from '@/mock/avatars'

// --- Row types: the database as the fake server sees it -------------------

/** A Chat_users row. */
export interface ChatUserRow {
  user_id: number
  /** '<!-- invis -->' = hidden member (usually a moderator watching). */
  alias: string | null
  color: string
  lock: 'Off' | 'On'
  /** Read window: posts after `open`, before `close` (null = still open). */
  open: IsoTime
  close: IsoTime | null
  last_view: IsoTime | null
  max_post: number | null
  remaining_post: number | null
}

/** A Chat_rooms row, with its Chat_users rows and the game's status. */
export interface ChatRoomRow {
  id: number
  game_id: number
  game_title: string
  game_status: 'Sign-up' | 'In Progress' | 'Finished'
  name: string
  lock: 'Off' | 'On' | 'Secure'
  max_post: number | null
  remaining_post: number | null
  members: ChatUserRow[]
}

/** A Chat_messages row. */
export interface MessageRow {
  id: number
  room_id: number
  user_id: number
  message: string
  post_time: IsoTime
}

/** A player in a game's mock roster. */
export interface RosterRow {
  id: number
  name: string
  status: 'Living' | 'Dead'
}

/** A stored game order in the mock data. */
export interface OrderRow {
  player: string
  desc: string
  target: string
  text: string
  cancelled: boolean
  at: IsoTime
}

/** Players.ga_* fields for the logged-in player, plus Game_orders by day. */
export interface GameActionsRow {
  actions: string[]
  target_type: TargetType
  text: boolean
  group: string | null
  locked: boolean
  /** False once the player is dead (Players.death_day set). */
  alive?: boolean
  players: RosterRow[]
  history: { day: number; orders: OrderRow[] }[]
}

/** A game as stored: the API adds action_status. */
export type GameRow = Omit<Game, 'action_status'>

// --- Data ------------------------------------------------------------------

const now = Date.now()
const MIN = 60 * 1000
const HOUR = 60 * MIN
const at = (offsetMs: number): IsoTime => new Date(now + offsetMs).toISOString()

/** The mock's logged-in user. */
export const me: Me = { id: 7, name: 'Todd', avatar: avatars[7] ?? null }

/**
 * Users rows the fake login checks (name, password, level). Level '0' = blocked.
 * Only Todd has fake game data; the others exist to show the login errors.
 */
export const accounts: { id: number; name: string; password: string; level: '0' | '1' | '2' | '3' }[] = [
  { id: 7, name: 'Todd', password: 'wolf', level: '3' },
  { id: 98, name: 'Banned', password: 'wolf', level: '0' },
]

// Messages from this user id are Cassandra's own posts (automod results and the
// like), not a player: 306, as on the server (api/_chat.php).
export const CASSY_USER_ID = 306

// Helper: build a tally row. Each vote is [voter, vote_count], or with 'unvoted' or
// 'nightfall' (locked: it still counts) as a third item.
// A 'nightfall' votee row is a nightfall vote from someone with no current vote.
type VoteSpec = [voter: string, vote_count: number, flag?: 'unvoted' | 'nightfall']
const row = (votee: string, ...votes: VoteSpec[]): TallyRow => ({
  votee,
  votes: votes.map(([voter, vote_count, flag]) => ({
    voter,
    vote_count,
    unvoted: flag === 'unvoted',
    nightfall: flag === 'nightfall',
  })),
})

/** The mock games. */
export const games: GameRow[] = [
  {
    // Tied 4–4 with LHLV: Todd's last vote (31) came before Grimm's (38), so Todd leads → RED.
    // Some votes are locked by nightfall, so the card shows the darker part and the key.
    id: 2101,
    number: 812,
    parent_title: null,
    title: 'The Haunting of Hollow Creek',
    thread_id: 3759608,
    moderators: ['Bob Archer'],
    phase: 'day',
    day: 3,
    next_deadline: at(5 * HOUR + 12 * MIN),
    auto_vt: 'lhlv',
    tally: [
      row('Todd', ['Grimm', 4, 'nightfall'], ['Maple', 12, 'nightfall'], ['Owlbear', 20], ['Pip', 31]),
      row('Grimm', ['Todd', 6], ['Juniper', 14, 'nightfall'], ['Rook', 22], ['Sable', 38]),
      row('Maple', ['Thistle', 9, 'nightfall'], ['Wren', 15, 'unvoted']),
    ],
  },
  {
    // Tied 3–3 with no tiebreaker set → RED. Dusk under an hour away (seconds shown).
    id: 2098,
    number: 809,
    parent_title: null,
    title: 'Masons of the Marsh',
    thread_id: 3751120,
    moderators: ['Juniper'],
    phase: 'day',
    day: 2,
    next_deadline: at(42 * MIN + 30 * 1000),
    auto_vt: 'No',
    tally: [
      row('Maple', ['Todd', 3], ['Rook', 7], ['Wren', 19]),
      row('Todd', ['Maple', 5], ['Pip', 11], ['Sable', 21]),
      row('nightfall', ['Thistle', 2]),
    ],
  },
  {
    // Tied 2–2 with LHV: Owlbear's first vote (2) is older than Todd's (5), so Owlbear leads → not red.
    id: 2104,
    number: 815,
    parent_title: null,
    title: 'Lovers & Liars',
    thread_id: 3762245,
    moderators: ['Sable', 'Wren'],
    phase: 'day',
    day: 1,
    next_deadline: at(27 * HOUR + 3 * MIN),
    auto_vt: 'lhv',
    tally: [
      row('Owlbear', ['Grimm', 2], ['Todd', 9]),
      row('Todd', ['Owlbear', 5], ['Juniper', 8]),
    ],
  },
  {
    // Night phase: no vote lead at night → not red. Countdown runs to the next dusk.
    id: 2095,
    number: 806,
    parent_title: null,
    title: 'Night of the Long Fangs',
    thread_id: 3748890,
    moderators: ['Rook'],
    phase: 'night',
    day: 4,
    next_deadline: at(19 * HOUR + 40 * MIN),
    auto_vt: 'lhlv',
    tally: [],
  },
  {
    // Long title; 8 players have votes, so the card shows the top 5 plus Todd's row
    // (1 vote, 8th). Grimm, Maple and Rook tie on 2; LHLV orders them. → not red.
    id: 2107,
    number: 818,
    parent_title: null,
    title: 'The Extraordinarily Long-Winded Chronicles of the Village That Could Not Agree on Anything',
    thread_id: 3765531,
    moderators: ['Thistle'],
    phase: 'day',
    day: 5,
    next_deadline: at(2 * 24 * HOUR + 6 * HOUR),
    auto_vt: 'lhlv',
    tally: [
      row('Pip', ['Grimm', 1], ['Maple', 3], ['Rook', 6], ['Sable', 8], ['Wren', 10]),
      row('Owlbear', ['Ash', 2], ['Birch', 11], ['Cedar', 15]),
      row('Rook', ['Fern', 5], ['Hazel', 24]),
      row('Grimm', ['Ivy', 7], ['Larch', 13]),
      row('Maple', ['Moss', 9], ['Reed', 19]),
      row('Sable', ['Sage', 16]),
      row('Wren', ['Tansy', 20]),
      row('Todd', ['Yew', 22]),
    ],
  },
]

// A time of day in BGG time (US Central, here as standard time -06:00) on the day
// `days` from now: the API's dusk and dawn for a Standard game.
const bggAt = (days: number, hhmm: string): IsoTime =>
  `${new Date(now + days * 24 * HOUR).toISOString().slice(0, 10)}T${hhmm}:00-06:00`

const signup = (s: Partial<Signup> & Pick<Signup, 'id' | 'title' | 'complex'>): Signup => ({
  thread_id: 3760000 + s.id,
  moderators: ['Owlbear'],
  signed: 0,
  max_players: null,
  start_date: null,
  swf: false,
  full_since: null,
  i_am_in: false,
  automod: false,
  deadline_speed: 'Standard',
  dusk: null,
  dawn: null,
  day_minutes: null,
  night_minutes: null,
  ...s,
})

/** The mock sign-up list. */
export const signups: Signup[] = [
  signup({
    id: 2110, title: 'Winter Wolves: A Newbie Game', complex: 'Newbie', moderators: ['Bob Archer'],
    signed: 9, max_players: 13, start_date: at(4 * 24 * HOUR), i_am_in: true,
    dusk: bggAt(4, '18:00'), dawn: bggAt(5, '09:00'),
  }),
  signup({
    id: 2111, title: 'Clockwork Conspiracy', complex: 'High', moderators: ['Owlbear', 'Pip'],
    signed: 15, max_players: 16, swf: true, // starts when full
    deadline_speed: 'Fast', day_minutes: 24 * 60, night_minutes: 12 * 60,
  }),
  signup({
    id: 2112, title: 'The Midnight Masquerade', complex: 'Medium', moderators: ['Maple'],
    signed: 4, start_date: at(11 * 24 * HOUR), // no player limit
    dusk: bggAt(11, '20:00'), dawn: bggAt(12, '08:00'),
  }),
  signup({
    id: 2113, title: 'Lantern Festival Fast Fiver', complex: 'Low', moderators: ['Juniper'],
    signed: 3, max_players: 5, start_date: at(26 * HOUR),
    deadline_speed: 'Fast', day_minutes: 12 * 60, night_minutes: 6 * 60,
  }),
  signup({
    id: 2114, title: 'The Long Night', complex: 'Extreme', moderators: ['Thistle', 'Rook'],
    signed: 2, max_players: 21, start_date: at(20 * 24 * HOUR),
    dusk: bggAt(20, '21:00'), dawn: bggAt(21, '10:00'),
  }),
  signup({
    id: 2115, title: "Kima's Labyrinth", complex: 'Kima', moderators: ['Grimm'],
    signed: 6, max_players: 9, swf: true,
    dusk: bggAt(0, '19:00'), dawn: bggAt(1, '07:00'),
  }),
  // Stale: start date long past (a 1999 "parking" date) and 10 days past.
  signup({
    id: 2116, title: 'Number Theory', complex: 'High', moderators: ['Wren'],
    signed: 4, max_players: 25, start_date: '1999-12-07T06:00:00Z',
    dusk: bggAt(0, '18:00'), dawn: bggAt(1, '09:00'),
  }),
  signup({
    id: 2117, title: 'Avalon Werewolf', complex: 'Medium', moderators: ['Sable', 'Wren'],
    signed: 7, max_players: 13, start_date: at(-10 * 24 * HOUR),
    dusk: bggAt(-10, '18:00'), dawn: bggAt(-9, '09:00'),
  }),
  // Stale starts-when-full games: full for 40 days, and open for 400 days.
  signup({
    id: 2119, title: 'Full House, No Host', complex: 'Low', moderators: ['Rook'],
    signed: 12, max_players: 12, swf: true, start_date: at(-60 * 24 * HOUR), full_since: at(-40 * 24 * HOUR),
    dusk: bggAt(0, '18:00'), dawn: bggAt(1, '09:00'),
  }),
  signup({
    id: 2120, title: 'Waiting for Godot', complex: 'Medium', moderators: ['Pip'],
    signed: 5, max_players: 15, swf: true, start_date: at(-400 * 24 * HOUR),
    dusk: bggAt(0, '18:00'), dawn: bggAt(1, '09:00'),
  }),
  // Automod with a past date: never stale (the front page keeps automod games).
  signup({
    id: 2118, title: 'Robot Uprising (automod)', complex: 'Low', moderators: ['Cassandra'],
    signed: 5, max_players: 7, start_date: at(-10 * 24 * HOUR), automod: true,
    deadline_speed: 'Fast', day_minutes: 48 * 60, night_minutes: 24 * 60,
  }),
]

// --- Chat (shaped like the tables, not like the API) ----------------------
// The api layer plays the PHP server: it reads these rows, applies the main
// site's checks and sends the app only what the player may see. Screens never
// see user ids, real names behind aliases, hidden members or out-of-window posts.

// Users.name, for posters who are not (or no longer) in Chat_users.
export const users: Record<number, string> = { 306: 'Cassandra', 3: 'Bob Archer', 7: 'Todd', 12: 'Grimm', 15: 'Sable', 18: 'Wren', 21: 'Rook', 24: 'Juniper', 33: 'Thistle' }

// A Chat_users row. alias '<!-- invis -->' = hidden member (usually a moderator
// watching). lock 'On' with a close time = the player left or was removed.
// open/close = the window of posts they may read; close null = still open.
const cu = (user_id: number, color: string, extra: Partial<ChatUserRow> = {}): ChatUserRow => ({
  user_id,
  alias: null,
  color,
  lock: 'Off',
  open: at(-30 * 24 * HOUR),
  close: null,
  last_view: null,
  max_post: null, // per-player post limit (rare)
  remaining_post: null,
  ...extra,
})

// Chat_rooms, each with its Chat_users rows and the game's status.
// lock: 'Off' | 'On' | 'Secure'. max_post/remaining_post: room-wide limit (rare).
export const chatRooms: ChatRoomRow[] = [
  {
    id: 501,
    game_id: 2101,
    game_title: 'The Haunting of Hollow Creek',
    game_status: 'In Progress',
    name: 'Wolf Den',
    lock: 'Off',
    max_post: null,
    remaining_post: null,
    members: [
      cu(7, '#8e24aa', { alias: 'Fang', last_view: at(-50 * MIN) }),
      cu(12, '#00897b', { alias: 'Howl' }),
      cu(15, '#f4511e', { alias: 'Shadow' }),
      cu(3, '#1e88e5', { alias: '<!-- invis -->' }), // the moderator, watching unseen
    ],
  },
  {
    id: 502,
    game_id: 2101,
    game_title: 'The Haunting of Hollow Creek',
    game_status: 'In Progress',
    name: 'Mod chat - Todd',
    lock: 'Off',
    max_post: null,
    remaining_post: null,
    members: [
      cu(7, '#8e24aa', { last_view: at(-2 * HOUR) }),
      cu(3, '#1e88e5'),
    ],
  },
  {
    id: 503,
    game_id: 2098,
    game_title: 'Masons of the Marsh',
    game_status: 'In Progress',
    name: 'Mason Chat',
    lock: 'Off',
    max_post: 10,
    remaining_post: 3,
    members: [
      // Todd was added part-way through: posts before `open` stay hidden from him.
      cu(7, '#8e24aa', { open: at(-100 * MIN), last_view: at(-30 * MIN) }),
      cu(18, '#43a047'),
      cu(21, '#6d4c41'),
      cu(33, '#5e35b1', { lock: 'On', close: at(-2 * HOUR) }), // left the room: not listed
    ],
  },
  {
    id: 504,
    game_id: 2104,
    game_title: 'Lovers & Liars',
    game_status: 'In Progress',
    name: 'Lovers',
    lock: 'Off',
    max_post: null,
    remaining_post: null,
    members: [
      // A per-player post limit, here only to show the pill.
      cu(7, '#8e24aa', { last_view: at(-5 * MIN), max_post: 5, remaining_post: 1 }),
      cu(24, '#d81b60'),
    ],
  },
  {
    id: 505,
    game_id: 2095,
    game_title: 'Night of the Long Fangs',
    game_status: 'In Progress',
    name: 'Seer – Mod',
    lock: 'Secure', // read-only for the player
    max_post: null,
    remaining_post: null,
    members: [
      cu(7, '#8e24aa', { last_view: at(-9 * HOUR) }),
      cu(21, '#6d4c41'),
    ],
  },
  {
    id: 506,
    game_id: 2095,
    game_title: 'Night of the Long Fangs',
    game_status: 'In Progress',
    name: 'Vigilantes',
    lock: 'Off',
    max_post: null,
    remaining_post: null,
    members: [
      // Todd's window closed 4 hours ago: he keeps what came before, sees nothing after.
      cu(7, '#8e24aa', { close: at(-4 * HOUR), last_view: at(-5 * HOUR) }),
      cu(21, '#6d4c41'),
    ],
  },
]

// Chat_messages. Unread = post_time later than your last_view, inside your window.
let nextId = 9000
// Game-action posts are stored as bold text, e.g. "<b>Kill Maple </b>", as on the main site.
const msg = (room_id: number, user_id: number, minutesAgo: number, message: string): MessageRow => ({
  id: nextId++,
  room_id,
  user_id,
  message,
  post_time: at(-minutesAgo * MIN),
})

/** The mock chat messages. */
export const chatMessages: MessageRow[] = [
  // Wolf Den: 3 unread.
  msg(501, 12, 180, 'Kill tonight: I say Maple. She is reading us too well.'),
  msg(501, 7, 170, 'Agreed. I can bus Grimm a little today to look clean.'),
  msg(501, 12, 125, '<b>Kill Maple </b>'),
  msg(501, 15, 120, 'Careful, the seer claim might come tomorrow.'),
  msg(501, 12, 35, 'Heads up — Todd is tied for the lead on the wagon.'),
  msg(501, 15, 20, 'Pip just voted you. We need one more on Grimm before dusk.'),
  msg(501, 12, 4, 'On it. Posting my vote now.'),
  // Mod chat - Todd: read
  msg(502, 3, 300, 'Your night action is due by dawn.'),
  msg(502, 7, 290, 'Target: Owlbear.'),
  msg(502, 3, 285, 'Received.'),
  // Mason Chat: 1 unread. The first post is before Todd joined: never sent to him.
  msg(503, 33, 200, 'SECRET-BEFORE-JOIN: Thistle here, before Todd was added.'),
  msg(503, 18, 90, 'Masons confirmed: the three of us.'),
  msg(503, 7, 80, 'Let us not all vote Maple at once.'),
  msg(503, 21, 10, 'Dusk in under an hour. Stay off Todd, please.'),
  // Lovers: read
  msg(504, 24, 60, 'If you die, I die. Please be careful today.'),
  msg(504, 7, 50, 'Noted 😅'),
  // Seer – Mod: 2 unread, read-only
  msg(505, 306, 610, 'You viewed Wren as a Non-Wolf'), // as the site's automod posts it
  msg(505, 21, 600, 'Night 3 result: Grimm is a wolf.'),
  msg(505, 21, 120, 'Night 4: send your target when this room unlocks at dawn.'),
  msg(505, 21, 100, 'Reminder: results are posted here only.'),
  // Vigilantes: one post inside Todd's window (read), one after it closed (never sent).
  msg(506, 21, 360, 'Vigilante plan: we hold our shots until day 4.'),
  msg(506, 21, 60, 'SECRET-AFTER-CLOSE: posted after Todd left.'),
]

// Game_day_log, as the API sends it: when each phase began (the moderator's dawn or
// dusk post). Wolf Den talks through Night 2 into Day 3; Seer – Mod into Night 4.
const phase = (p: 'day' | 'night', day: number, minutesAgo: number) => ({ phase: p, day, started_at: at(-minutesAgo * MIN) })
/** Each mock game's day and night starts, oldest first, for the chat's phase labels. */
export const gamePhases: Record<number, { phase: 'day' | 'night'; day: number; started_at: string }[]> = {
  2101: [phase('day', 1, 3000), phase('night', 1, 2400), phase('day', 2, 1700), phase('night', 2, 240), phase('day', 3, 60)],
  2095: [phase('day', 3, 1500), phase('night', 3, 900), phase('day', 4, 605), phase('night', 4, 130)],
}

// --- Game actions (Players.ga_desc / game_action / ga_text / ga_group / ga_lock, Game_orders) ---

// Everyone in each game, for target lists. Moderators are not players.
const P: Record<string, number> = { Todd: 7, Bob: 3, Grimm: 12, Sable: 15, Wren: 18, Rook: 21, Juniper: 24, Maple: 30, Owlbear: 31, Pip: 32, Thistle: 33 }
const pid = (name: string): number => {
  const id = P[name]
  if (id === undefined) throw new Error(`Mock data: no player id for ${name}`)
  return id
}
const roster = (living: string[], dead: string[] = []): RosterRow[] => [
  ...living.map((n) => ({ id: pid(n), name: n, status: 'Living' as const })),
  ...dead.map((n) => ({ id: pid(n), name: n, status: 'Dead' as const })),
]
const order = (player: string, desc: string, target: string, minutesAgo: number, extra: Partial<OrderRow> = {}): OrderRow => ({
  player,
  desc,
  target,
  text: '',
  cancelled: false,
  at: at(-minutesAgo * MIN),
  ...extra,
})

// Per game: what the logged-in player may do this phase, plus orders so far.
//   actions:     ga_desc split on commas ([] = no actions, but locking still matters)
//   target_type: 'none' | 'alive' | 'dead' | 'all'  (Players.game_action)
//   text:        free-text box (ga_text = 'on')
//   group:       ga_group; the latest order from anyone in the group counts
//   history:     Game_orders by day, newest day first
export const gameActions: Record<number, GameActionsRow> = {
  // Wolves group: Grimm already put in tonight's kill for the group, but not a
  // recruit → "1 of 2 orders in".
  2101: {
    actions: ['Kill', 'Recruit'],
    target_type: 'alive',
    text: false,
    group: 'Wolves',
    locked: false,
    players: roster(['Todd', 'Grimm', 'Sable', 'Maple', 'Owlbear', 'Pip', 'Juniper', 'Wren'], ['Rook', 'Thistle']),
    history: [
      { day: 3, orders: [order('Grimm', 'Kill', 'Maple', 125)] },
      {
        day: 2,
        orders: [
          order('Todd', 'Kill', 'Thistle', 26 * 60),
          order('Grimm', 'Kill', 'Wren', 27 * 60, { cancelled: true }),
          order('Grimm', 'Kill', 'Wren', 28 * 60),
        ],
      },
      { day: 1, orders: [order('Sable', 'Kill', 'Rook', 50 * 60)] },
    ],
  },
  // Mason: no actions, but must still lock to bring dawn early.
  2098: {
    actions: [],
    target_type: 'none',
    text: false,
    group: null,
    locked: false,
    players: roster(['Todd', 'Maple', 'Rook', 'Wren', 'Pip', 'Sable'], ['Thistle']),
    history: [],
  },
  // Bodyguard: nothing submitted yet → "Action needed".
  2104: {
    actions: ['Protect'],
    target_type: 'alive',
    text: false,
    group: null,
    locked: false,
    players: roster(['Todd', 'Owlbear', 'Grimm', 'Juniper', 'Pip'], ['Maple']),
    history: [],
  },
  // Seer with a note box; already submitted and locked for dawn.
  2095: {
    actions: ['Investigate'],
    target_type: 'alive',
    text: true,
    group: null,
    locked: true,
    players: roster(['Todd', 'Grimm', 'Owlbear', 'Pip', 'Maple'], ['Sable', 'Juniper']),
    history: [
      { day: 4, orders: [order('Todd', 'Investigate', 'Owlbear', 40, { text: 'Please send result before dawn' })] },
      { day: 3, orders: [order('Todd', 'Investigate', 'Grimm', 25 * 60)] },
    ],
  },
  // Medium who can raise the dead; during the day "Today's daykill victim" is offered.
  2107: {
    actions: ['Resurrect'],
    target_type: 'dead',
    text: false,
    group: null,
    locked: false,
    players: roster(['Todd', 'Pip', 'Grimm', 'Maple', 'Rook', 'Sable', 'Juniper'], ['Wren', 'Owlbear']),
    history: [],
  },
}
