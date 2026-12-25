// Fake data for the mockups (npm run dev), kept as the database's rows. The fake
// server (server.ts) reads them with the server's rules and answers in the API's
// own shapes (cassy-shared/api), so the screens can't tell it from the real API.
// Times are relative to page load, so countdowns and "unread" always look right.

import type { CardTallyLine, Complexity, Front, FrontGame, FrontMarker, FrontSignup, Me, MyGame, OrderTargetType, Signup, TallyVote } from 'cassy-shared/api'
import { avatars } from './avatars'

/** UTC, ISO 8601. */
export type IsoTime = string

/** A Chat_users row: your place in a room. */
export interface ChatUserRow {
  user_id: number
  /** The alias the room shows; '<!-- invis -->' = a hidden member (a moderator watching). */
  alias: string | null
  color: string
  lock: 'Off' | 'On'
  /** Read window: posts from `open` until `close` (null: still open). */
  open: IsoTime
  close: IsoTime | null
  /** Read pointer: the last main-flow message read; null: none yet. */
  last_read: number | null
  /** Read pointers in threads, by first message. */
  thread_read: Record<number, number>
  max_post: number | null
  remaining_post: number | null
}

/** A Chat_rooms row, with its Chat_users rows and its game. */
export interface ChatRoomRow {
  id: number
  game_id: number
  game_title: string
  game_status: 'Sign-up' | 'In Progress' | 'Finished'
  /** The game's moderators: they read every room and may hide messages. */
  moderators: number[]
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
  /** Cleaned HTML, as stored. */
  message: string
  post_time: IsoTime
  /** The message it quotes. */
  reply_to?: number
  /** A thread reply: the thread's first message. */
  thread_root?: number
  /** Emoji → who reacted (user ids), oldest first. */
  reactions?: Record<string, number[]>
  edited_at?: IsoTime
  /** Earlier versions, oldest first. */
  versions?: { message: string; replaced_at: IsoTime }[]
  hidden?: boolean
}

/** A player in a game's roster, for order targets. */
export interface RosterRow {
  id: number
  name: string
  status: 'Living' | 'Dead'
}

/** A Game_orders row, as the history shows it. */
export interface OrderRow {
  id: number
  day: number
  player: string
  mine: boolean
  action: string
  target: string | null
  daykill: boolean
  note: string
  canceled: boolean
  at: IsoTime
}

/** Your seat's order setup in a game (Seats.ga_*), its roster and its orders. */
export interface SeatOrdersRow {
  actions: string[]
  target_type: OrderTargetType
  note: boolean
  group: string | null
  locked: boolean
  alive: boolean
  players: RosterRow[]
  /** Every order, newest first. */
  orders: OrderRow[]
}

const now = Date.now()
const MIN = 60 * 1000
const HOUR = 60 * MIN
const at = (offsetMs: number): IsoTime => new Date(now + offsetMs).toISOString()

/** The mock's logged-in user. */
export const me: Me = { id: 7, name: 'Todd', level: 3, avatar: avatars[7] ?? null }

/**
 * Users the fake login knows (any other name is refused, as a wrong password is).
 * Level 0: blocked. Three wrong passwords in a row: "too many tries" for 2 minutes.
 */
export const accounts: { id: number; name: string; password: string; level: 0 | 1 | 2 | 3 }[] = [
  { id: 7, name: 'Todd', password: 'wolf', level: 3 },
  { id: 98, name: 'Banned', password: 'wolf', level: 0 },
]

/** Cassandra's own user id: her posts are her notices, not a player's. */
export const CASSY_USER_ID = 306

/** Users.name by id. */
export const users: Record<number, string> = {
  306: 'Cassandra', 3: 'Bob Archer', 7: 'Todd', 12: 'Grimm', 15: 'Sable', 18: 'Wren', 21: 'Rook', 24: 'Juniper',
  30: 'Maple', 31: 'Owlbear', 32: 'Pip', 33: 'Thistle', 40: 'Ash', 41: 'Birch', 42: 'Cedar', 43: 'Fern', 44: 'Hazel',
  45: 'Ivy', 46: 'Larch', 47: 'Moss', 48: 'Reed', 49: 'Sage', 50: 'Tansy', 51: 'Yew',
}
const idOf = (name: string): number => {
  const found = Object.entries(users).find(([, n]) => n === name)
  if (!found) throw new Error(`Mock data: no user named ${name}`)
  return Number(found[0])
}

// A tally line. Each vote is [voter, voteNumber], or with 'unvoted' or 'nightfall'
// (locked by a nightfall vote: it still counts) as a third item. `alias` maps
// names to the aliases an alias game shows. A line for a non-player ("nightfall")
// has isPlayer false and no id. In an alias game (aliases not public, you don't
// edit it, not Finished) the server blanks every id, as here; `mine` and
// `isPlayer` are worked out first, so they still hold.
type VoteSpec = [voter: string, voteNumber: number, flag?: 'unvoted' | 'nightfall']
const line = (votee: string, alias: Record<string, string>, ...votes: VoteSpec[]): CardTallyLine => {
  const person = votee !== 'nightfall'
  const hideIds = Object.keys(alias).length > 0
  const list: TallyVote[] = votes.map(([voter, voteNumber, flag]) => ({
    id: hideIds ? null : idOf(voter),
    isPlayer: true,
    name: alias[voter] ?? voter,
    voteNumber,
    unvoted: flag === 'unvoted',
    nightfall: flag === 'nightfall',
  }))
  return {
    id: person && !hideIds ? idOf(votee) : null,
    isPlayer: person,
    name: alias[votee] ?? votee,
    count: list.filter((v) => !v.unvoted).length,
    votes: list,
    mine: person && idOf(votee) === me.id,
  }
}
const mods = (...names: string[]) => names.map((name) => ({ id: idOf(name), name }))

/** A game as stored: the API adds your order state. */
export type GameRow = Omit<MyGame, 'orders'>

/** The aliases the vote counter shows in Lovers & Liars, a vote-by-alias game. */
const LOVERS_ALIASES: Record<string, string> = { Todd: 'Fang', Owlbear: 'Bramble', Grimm: 'Cinder', Juniper: 'Dewdrop' }

/** The running games you play in. */
export const games: GameRow[] = [
  {
    // Tied 4–4 with LHLV: Todd's last vote (31) came before Grimm's (38), so Todd leads → red.
    // Some votes are locked by nightfall, so the card shows the darker part and the key.
    id: 2101, number: 812, parentTitle: null, title: 'The Haunting of Hollow Creek', threadId: 3759608,
    moderators: mods('Bob Archer'), phase: 'day', day: 3, nextDeadline: at(5 * HOUR + 12 * MIN), autoVt: 'lhlv',
    tally: {
      day: 3, tieBreak: 'lhlv', lines: [
        line('Todd', {}, ['Grimm', 4, 'nightfall'], ['Maple', 12, 'nightfall'], ['Owlbear', 20], ['Pip', 31]),
        line('Grimm', {}, ['Todd', 6], ['Juniper', 14, 'nightfall'], ['Rook', 22], ['Sable', 38]),
        line('Maple', {}, ['Thistle', 9, 'nightfall'], ['Wren', 15, 'unvoted']),
      ],
    },
  },
  {
    // Tied 3–3 with no tiebreaker set → red. Dusk under an hour away (seconds shown).
    id: 2098, number: 809, parentTitle: null, title: 'Masons of the Marsh', threadId: 3751120,
    moderators: mods('Juniper'), phase: 'day', day: 2, nextDeadline: at(42 * MIN + 30 * 1000), autoVt: 'No',
    tally: {
      day: 2, tieBreak: 'lhlv', lines: [
        line('Maple', {}, ['Todd', 3], ['Rook', 7], ['Wren', 19]),
        line('Todd', {}, ['Maple', 5], ['Pip', 11], ['Sable', 21]),
        line('nightfall', {}, ['Thistle', 2]),
      ],
    },
  },
  {
    // A vote-by-alias game: the tally shows aliases, and your line is marked `mine`
    // by the server (your alias here is Fang). Tied 2–2 with LHV: Bramble's first
    // vote (2) is older than Fang's (5), so Bramble leads → amber, not red.
    id: 2104, number: 815, parentTitle: null, title: 'Lovers & Liars', threadId: 3762245,
    moderators: mods('Sable', 'Wren'), phase: 'day', day: 1, nextDeadline: at(27 * HOUR + 3 * MIN), autoVt: 'lhv',
    tally: {
      day: 1, tieBreak: 'lhv', lines: [
        line('Owlbear', LOVERS_ALIASES, ['Grimm', 2], ['Todd', 9]),
        line('Todd', LOVERS_ALIASES, ['Owlbear', 5], ['Juniper', 8]),
      ],
    },
  },
  {
    // Night: no vote lead at night → calm. The countdown runs to the next dawn.
    id: 2095, number: 806, parentTitle: null, title: 'Night of the Long Fangs', threadId: 3748890,
    moderators: mods('Rook'), phase: 'night', day: 4, nextDeadline: at(19 * HOUR + 40 * MIN), autoVt: 'lhlv',
    tally: { day: 4, tieBreak: 'lhlv', lines: [] },
  },
  {
    // A long title; 8 players have votes, so the card shows the top 5 plus your line
    // (1 vote, 8th). Grimm, Maple and Rook tie on 2; LHLV orders them.
    id: 2107, number: 818, parentTitle: null,
    title: 'The Extraordinarily Long-Winded Chronicles of the Village That Could Not Agree on Anything',
    threadId: 3765531, moderators: mods('Thistle'), phase: 'day', day: 5, nextDeadline: at(2 * 24 * HOUR + 6 * HOUR), autoVt: 'lhlv',
    tally: {
      day: 5, tieBreak: 'lhlv', lines: [
        line('Pip', {}, ['Grimm', 1], ['Maple', 3], ['Rook', 6], ['Sable', 8], ['Wren', 10]),
        line('Owlbear', {}, ['Ash', 2], ['Birch', 11], ['Cedar', 15]),
        line('Rook', {}, ['Fern', 5], ['Hazel', 24]),
        line('Grimm', {}, ['Ivy', 7], ['Larch', 13]),
        line('Maple', {}, ['Moss', 9], ['Reed', 19]),
        line('Sable', {}, ['Sage', 16]),
        line('Wren', {}, ['Tansy', 20]),
        line('Todd', {}, ['Yew', 22]),
      ],
    },
  },
]

// A time of day in BGG time (US Central, here as standard time -06:00) on the day
// `days` from now: a Standard game's first dusk and dawn.
const bggAt = (days: number, hhmm: string): IsoTime =>
  new Date(`${new Date(now + days * 24 * HOUR).toISOString().slice(0, 10)}T${hhmm}:00-06:00`).toISOString()

const signup = (s: Partial<Signup> & Pick<Signup, 'id' | 'title' | 'complex'>): Signup => ({
  threadId: 3760000 + s.id,
  moderators: mods('Owlbear'),
  signed: 0,
  maxPlayers: null,
  startDate: null,
  whenFull: false,
  fullSince: null,
  iAmIn: false,
  automod: false,
  speed: 'Standard',
  dusk: null,
  dawn: null,
  dayMinutes: null,
  nightMinutes: null,
  staleReason: null,
  ...s,
})

/** The games in Sign-up. The server works out which are stale (staleReason). */
export const signups: Signup[] = [
  signup({
    id: 2110, title: 'Winter Wolves: A Newbie Game', complex: 'Newbie', moderators: mods('Bob Archer'),
    signed: 9, maxPlayers: 13, startDate: at(4 * 24 * HOUR), iAmIn: true,
    dusk: bggAt(4, '18:00'), dawn: bggAt(5, '09:00'),
  }),
  signup({
    id: 2111, title: 'Clockwork Conspiracy', complex: 'High', moderators: mods('Owlbear', 'Pip'),
    signed: 15, maxPlayers: 16, whenFull: true, speed: 'Fast', dayMinutes: 24 * 60, nightMinutes: 12 * 60,
  }),
  signup({
    id: 2112, title: 'The Midnight Masquerade', complex: 'Medium', moderators: mods('Maple'),
    signed: 4, startDate: at(11 * 24 * HOUR), dusk: bggAt(11, '20:00'), dawn: bggAt(12, '08:00'),
  }),
  signup({
    id: 2113, title: 'Lantern Festival Fast Fiver', complex: 'Low', moderators: mods('Juniper'),
    signed: 3, maxPlayers: 5, startDate: at(26 * HOUR), speed: 'Fast', dayMinutes: 12 * 60, nightMinutes: 6 * 60,
  }),
  signup({
    id: 2114, title: 'The Long Night', complex: 'Extreme', moderators: mods('Thistle', 'Rook'),
    signed: 2, maxPlayers: 21, startDate: at(20 * 24 * HOUR), dusk: bggAt(20, '21:00'), dawn: bggAt(21, '10:00'),
  }),
  signup({
    id: 2115, title: "Kima's Labyrinth", complex: 'Kima', moderators: mods('Grimm'),
    signed: 6, maxPlayers: 9, whenFull: true, dusk: bggAt(0, '19:00'), dawn: bggAt(1, '07:00'),
  }),
  // Stale: the start date long past (a 1999 "parking" date), and 10 days past.
  signup({
    id: 2116, title: 'Number Theory', complex: 'High', moderators: mods('Wren'),
    signed: 4, maxPlayers: 25, startDate: '1999-12-07T06:00:00Z', dusk: bggAt(0, '18:00'), dawn: bggAt(1, '09:00'),
    staleReason: 'date',
  }),
  signup({
    id: 2117, title: 'Avalon Werewolf', complex: 'Medium', moderators: mods('Sable', 'Wren'),
    signed: 7, maxPlayers: 13, startDate: at(-10 * 24 * HOUR), dusk: bggAt(-10, '18:00'), dawn: bggAt(-9, '09:00'),
    staleReason: 'date',
  }),
  // Stale starts-when-full games: full for 40 days, and open for 400 days.
  signup({
    id: 2119, title: 'Full House, No Host', complex: 'Low', moderators: mods('Rook'),
    signed: 12, maxPlayers: 12, whenFull: true, startDate: at(-60 * 24 * HOUR), fullSince: at(-40 * 24 * HOUR),
    dusk: bggAt(0, '18:00'), dawn: bggAt(1, '09:00'), staleReason: 'full',
  }),
  signup({
    id: 2120, title: 'Waiting for Godot', complex: 'Medium', moderators: mods('Pip'),
    signed: 5, maxPlayers: 15, whenFull: true, startDate: at(-400 * 24 * HOUR),
    dusk: bggAt(0, '18:00'), dawn: bggAt(1, '09:00'), staleReason: 'open',
  }),
  // Automod with a past date: never stale.
  signup({
    id: 2118, title: 'Robot Uprising (automod)', complex: 'Low', moderators: mods('Cassandra'),
    signed: 5, maxPlayers: 7, startDate: at(-10 * 24 * HOUR), automod: true,
    speed: 'Fast', dayMinutes: 48 * 60, nightMinutes: 24 * 60,
  }),
]

// --- The front page (GET /api/front, GET /api/front/markers) -----------------

/** A running or ended game for the front page. */
const frontGame = (
  g: Pick<FrontGame, 'id' | 'number' | 'title' | 'complex' | 'phase' | 'day'> & Partial<FrontGame>,
): FrontGame => ({ threadId: 3740000 + g.id, dusk: null, dawn: null, dayMinutes: null, nightMinutes: null, moderators: mods('Owlbear'), ...g })

/** A game you play, as the front page lists it (the front page has its complexity). */
const yours = (id: number, complex: Complexity, dusk: string, dawn: string): FrontGame => {
  const g = games.find((x) => x.id === id)!
  return frontGame({ id, number: g.number, threadId: g.threadId, title: g.title, complex, phase: g.phase, day: g.day, dusk, dawn, moderators: g.moderators })
}

/** A sign-up as the front page lists it. */
const frontSignup = (s: Signup): FrontSignup => ({
  id: s.id,
  threadId: s.threadId,
  title: s.title,
  complex: s.complex,
  whenFull: s.whenFull,
  startDate: s.whenFull ? null : s.startDate,
  dusk: s.dusk ? new Date(s.dusk).toLocaleTimeString('en-GB', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit' }) : null,
  dawn: s.dawn ? new Date(s.dawn).toLocaleTimeString('en-GB', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit' }) : null,
  dayMinutes: s.dayMinutes,
  nightMinutes: s.nightMinutes,
  automod: s.automod,
  players: s.signed,
  maxPlayers: s.maxPlayers,
  moderators: s.moderators,
})

const open = signups.filter((s) => s.staleReason === null)

/** The front page's six panels, the same for everyone. */
export const front: Front = {
  inProgressFast: [
    frontGame({ id: 2122, number: 820, title: 'Speed Wolves IX', complex: 'Low', phase: 'night', day: 2, dayMinutes: 20, nightMinutes: 10, moderators: mods('Grimm') }),
    frontGame({ id: 2124, number: 822, title: 'Lightning at Lantern Hill', complex: 'Medium', phase: 'day', day: 4, dayMinutes: 12 * 60, nightMinutes: 6 * 60, moderators: mods('Cassandra') }),
  ],
  inProgressStandard: [
    yours(2101, 'Medium', '18:00', '09:00'),
    yours(2098, 'Newbie', '17:00', '08:00'),
    yours(2104, 'High', '21:00', '10:00'),
    yours(2095, 'Extreme', '20:00', '08:00'),
    yours(2107, 'Kima', '19:00', '07:00'),
    frontGame({ id: 2093, number: 804, title: 'The Crimson Moon', complex: 'Medium', phase: 'day', day: 6, dusk: '18:00', dawn: '09:00', moderators: mods('Sable') }),
    frontGame({ id: 2130, number: 825, title: 'Tiny Town', complex: 'Low', phase: 'night', day: 1, dusk: '20:00', dawn: '08:00', moderators: mods('Todd') }),
    frontGame({ id: 2090, number: 801, title: 'Village of the Damned', complex: 'High', phase: 'night', day: 8, dusk: '22:00', dawn: '10:00', moderators: mods('Rook', 'Wren') }),
  ],
  recentlyEnded: [
    frontGame({ id: 2088, number: 799, title: 'Frost on the Fields', complex: 'Medium', phase: 'night', day: 7, dusk: '18:00', dawn: '09:00', moderators: mods('Maple') }),
    frontGame({ id: 2087, number: 798, title: 'The Tinker’s Gambit', complex: 'High', phase: 'day', day: 5, dusk: '19:00', dawn: '08:00', moderators: mods('Pip') }),
    frontGame({ id: 2085, number: 796, title: 'Speed Wolves VIII', complex: 'Low', phase: 'day', day: 3, dayMinutes: 20, nightMinutes: 10, moderators: mods('Grimm') }),
    frontGame({ id: 2084, number: 795, title: 'A Quiet Little Hamlet', complex: 'Newbie', phase: 'night', day: 4, dusk: '18:00', dawn: '09:00', moderators: mods('Bob Archer') }),
    frontGame({ id: 2081, number: 792, title: 'Bloodlines', complex: 'Extreme', phase: 'day', day: 9, dusk: '21:00', dawn: '10:00', moderators: mods('Thistle') }),
  ],
  signupFast: open.filter((s) => s.speed === 'Fast').map(frontSignup),
  signupStandard: open.filter((s) => s.speed === 'Standard' && !s.whenFull).map(frontSignup),
  signupWhenFull: open.filter((s) => s.speed === 'Standard' && s.whenFull).map(frontSignup),
}

/** Your markers on the front page's games. */
export const frontMarkers: FrontMarker[] = [
  ...[2101, 2098, 2104, 2095, 2107].map((gameId) => ({ gameId, signedUp: true, newChat: [2101, 2098, 2095].includes(gameId), needsReplacement: false })),
  { gameId: 2130, signedUp: true, newChat: false, needsReplacement: false },
  { gameId: 2093, signedUp: false, newChat: false, needsReplacement: true },
  { gameId: 2087, signedUp: true, newChat: false, needsReplacement: false },
  { gameId: 2110, signedUp: true, newChat: false, needsReplacement: false },
]

// --- Chat (as the tables hold it) ------------------------------------------

/** A hidden member's alias: a moderator reading unseen. */
export const INVIS = '<!-- invis -->'

const cu = (user_id: number, color: string, extra: Partial<ChatUserRow> = {}): ChatUserRow => ({
  user_id,
  alias: null,
  color,
  lock: 'Off',
  open: at(-30 * 24 * HOUR),
  close: null,
  last_read: null,
  thread_read: {},
  max_post: null,
  remaining_post: null,
  ...extra,
})

const room = (r: Partial<ChatRoomRow> & Pick<ChatRoomRow, 'id' | 'game_id' | 'game_title' | 'name' | 'members'>): ChatRoomRow => ({
  game_status: 'In Progress',
  moderators: [],
  lock: 'Off',
  max_post: null,
  remaining_post: null,
  ...r,
})

// Message ids count up across all rooms. The read pointers below name them.
let nextId = 9000
const msg = (room_id: number, user_id: number, minutesAgo: number, message: string, extra: Partial<MessageRow> = {}): MessageRow => ({
  id: nextId++,
  room_id,
  user_id,
  message,
  post_time: at(-minutesAgo * MIN),
  ...extra,
})

/** The chat messages, oldest first (ids 9000 up). */
export const chatMessages: MessageRow[] = [
  // Wolf Den (501), an alias room: Todd is Fang. A reply, reactions, an edit, a
  // mention of Fang and a thread whose two newest replies are unread.
  msg(501, 12, 180, 'Kill tonight: I say Maple. She is reading us too well.', { reactions: { '👍': [15, 7] } }), // 9000
  msg(501, 7, 170, 'Agreed. I can bus Grimm a little today to look clean.', { reply_to: 9000 }), // 9001
  msg(501, 12, 125, '<b>Kill Maple </b>'), // 9002
  msg(501, 15, 120, 'Careful, the seer claim might come <i>tomorrow</i>.', {
    edited_at: at(-117 * MIN),
    versions: [{ message: 'Careful, the seer claim might come today.', replaced_at: at(-117 * MIN) }],
  }), // 9003
  msg(501, 12, 118, 'Who do we think the seer is?', { reactions: { '🤔': [15] } }), // 9004: thread root
  msg(501, 15, 116, 'My money is on Wren. Too quiet yesterday.', { thread_root: 9004 }), // 9005
  msg(501, 7, 110, 'Wren or Pip. Pip asked about night results twice.', { thread_root: 9004 }), // 9006
  msg(501, 12, 40, 'Pip just claimed to have a "hunch" about Grimm. That is a seer tell.', { thread_root: 9004 }), // 9007
  msg(501, 15, 38, 'Then Pip tonight, not Maple?', { thread_root: 9004, reply_to: 9007 }), // 9008
  msg(501, 12, 35, 'Heads up: <span class="mention">@Fang</span> is tied for the lead on the wagon.'), // 9009
  msg(501, 15, 20, 'Pip just voted you. We need one more on Grimm before dusk.', { reactions: { '😬': [12, 7], '🐺': [12] } }), // 9010
  msg(501, 12, 4, 'On it. Posting my vote now.', { reply_to: 9010 }), // 9011
  // Mod chat - Todd (502): all read.
  msg(502, 3, 300, 'Your night action is due by dawn.'), // 9012
  msg(502, 7, 290, 'Target: Owlbear.'), // 9013
  msg(502, 3, 285, 'Received.', { reactions: { '👍': [7] } }), // 9014
  // Mason Chat (503). The first post is before Todd joined: never sent to him. One
  // post was hidden by the moderator: Todd sees only that something was there.
  msg(503, 33, 200, 'SECRET-BEFORE-JOIN: Thistle here, before Todd was added.'), // 9015
  msg(503, 18, 90, 'Masons confirmed: the three of us.'), // 9016
  msg(503, 21, 85, 'Thistle is the wolf, I am sure of it now.', { hidden: true }), // 9017
  msg(503, 7, 80, 'Let us not all vote Maple at once.'), // 9018
  msg(503, 21, 10, 'Dusk in under an hour. Stay off Todd, please.'), // 9019
  // Lovers (504): read.
  msg(504, 24, 60, 'If you die, I die. Please be careful today.'), // 9020
  msg(504, 7, 50, 'Noted 😅', { reactions: { '❤️': [24] } }), // 9021
  // Seer – Mod (505): 2 unread, read-only for Todd.
  msg(505, CASSY_USER_ID, 610, 'You viewed Wren as a Non-Wolf'), // 9022
  msg(505, 21, 600, 'Night 3 result: Grimm is a wolf.'), // 9023
  msg(505, 21, 120, 'Night 4: send your target when this room unlocks at dawn.'), // 9024
  msg(505, 21, 100, 'Reminder: results are posted here only.'), // 9025
  // Vigilantes (506): one post inside Todd's window (read), one after it closed (never sent).
  msg(506, 21, 360, 'Vigilante plan: we hold our shots until day 4.'), // 9026
  msg(506, 21, 60, 'SECRET-AFTER-CLOSE: posted after Todd left.'), // 9027
  // Werewolves (507) of Tiny Town, a game Todd moderates: he reads it unseen and,
  // as its editor, still sees the message he hid (marked hidden). All read.
  msg(507, 31, 75, 'Tiny Town wolves, assemble.'), // 9028
  msg(507, 32, 70, 'My real name is in my profile, ha.', { hidden: true }), // 9029
  msg(507, 31, 15, 'Kill the doctor first.'), // 9030
]

/** The chat rooms, each with its members' rows (read pointers name the messages above). */
export const chatRooms: ChatRoomRow[] = [
  room({
    id: 501, game_id: 2101, game_title: 'The Haunting of Hollow Creek', name: 'Wolf Den', moderators: [3],
    members: [
      cu(7, '#8e24aa', { alias: 'Fang', last_read: 9008, thread_read: { 9004: 9006 } }),
      cu(12, '#00897b', { alias: 'Howl' }),
      cu(15, '#f4511e', { alias: 'Shadow' }),
      cu(3, '#1e88e5', { alias: INVIS }), // the moderator, reading unseen
    ],
  }),
  room({
    id: 502, game_id: 2101, game_title: 'The Haunting of Hollow Creek', name: 'Mod chat - Todd', moderators: [3],
    members: [cu(7, '#8e24aa', { last_read: 9014 }), cu(3, '#1e88e5')],
  }),
  room({
    id: 503, game_id: 2098, game_title: 'Masons of the Marsh', name: 'Mason Chat', moderators: [24],
    max_post: 10, remaining_post: 3,
    members: [
      // Todd was added part-way through: posts before `open` stay hidden from him.
      cu(7, '#8e24aa', { open: at(-100 * MIN), last_read: 9018 }),
      cu(18, '#43a047'),
      cu(21, '#6d4c41'),
      cu(33, '#5e35b1', { lock: 'On', close: at(-2 * HOUR) }), // left the room: not listed
    ],
  }),
  room({
    id: 504, game_id: 2104, game_title: 'Lovers & Liars', name: 'Lovers', moderators: [15, 18],
    // A post limit of your own, here to show the pill.
    members: [cu(7, '#8e24aa', { last_read: 9021, max_post: 5, remaining_post: 1 }), cu(24, '#d81b60')],
  }),
  room({
    id: 505, game_id: 2095, game_title: 'Night of the Long Fangs', name: 'Seer – Mod', moderators: [21],
    lock: 'Secure', // read-only for the player
    members: [cu(7, '#8e24aa', { last_read: 9023 }), cu(21, '#6d4c41')],
  }),
  room({
    id: 506, game_id: 2095, game_title: 'Night of the Long Fangs', name: 'Vigilantes', moderators: [21],
    // Todd's window closed 4 hours ago: he keeps what came before, sees nothing after.
    members: [cu(7, '#8e24aa', { close: at(-4 * HOUR), last_read: 9026 }), cu(21, '#6d4c41')],
  }),
  room({
    id: 507, game_id: 2130, game_title: 'Tiny Town', name: 'Werewolves', moderators: [7],
    // Moderators are in every room; here Todd reads unseen, as a hidden member.
    members: [cu(31, '#c62828'), cu(32, '#ef6c00'), cu(7, '#1e88e5', { alias: INVIS, last_read: 9030 })],
  }),
]

/** When each phase began (Game_day_log), oldest first, by game. */
export const gamePhases: Record<number, { phase: 'day' | 'night'; day: number; startedAt: IsoTime }[]> = {
  2101: [
    { phase: 'day', day: 1, startedAt: at(-3000 * MIN) },
    { phase: 'night', day: 1, startedAt: at(-2400 * MIN) },
    { phase: 'day', day: 2, startedAt: at(-1700 * MIN) },
    { phase: 'night', day: 2, startedAt: at(-240 * MIN) },
    { phase: 'day', day: 3, startedAt: at(-60 * MIN) },
  ],
  2095: [
    { phase: 'day', day: 3, startedAt: at(-1500 * MIN) },
    { phase: 'night', day: 3, startedAt: at(-900 * MIN) },
    { phase: 'day', day: 4, startedAt: at(-605 * MIN) },
    { phase: 'night', day: 4, startedAt: at(-130 * MIN) },
  ],
}

// --- Game orders --------------------------------------------------------------

const roster = (living: string[], dead: string[] = []): RosterRow[] => [
  ...living.map((n) => ({ id: idOf(n), name: n, status: 'Living' as const })),
  ...dead.map((n) => ({ id: idOf(n), name: n, status: 'Dead' as const })),
]
let nextOrderId = 500
const order = (day: number, player: string, action: string, target: string | null, minutesAgo: number, extra: Partial<OrderRow> = {}): OrderRow => ({
  id: nextOrderId++,
  day,
  player,
  mine: player === me.name,
  action,
  target,
  daykill: false,
  note: '',
  canceled: false,
  at: at(-minutesAgo * MIN),
  ...extra,
})

/** A new order id for the fake server. */
export const newOrderId = (): number => nextOrderId++

/** Your seat's orders in each game. */
export const seatOrders: Record<number, SeatOrdersRow> = {
  // Wolves group: Grimm already put in tonight's kill for the group, but no
  // recruit → "1 of 2 orders in". Yesterday one kill was canceled and given again.
  2101: {
    actions: ['Kill', 'Recruit'], target_type: 'alive', note: false, group: 'Wolves', locked: false, alive: true,
    players: roster(['Todd', 'Grimm', 'Sable', 'Maple', 'Owlbear', 'Pip', 'Juniper', 'Wren'], ['Rook', 'Thistle']),
    orders: [
      order(3, 'Grimm', 'Kill', 'Maple', 125),
      order(2, 'Todd', 'Kill', 'Thistle', 26 * 60),
      order(2, 'Grimm', 'Kill', null, 27 * 60, { canceled: true }),
      order(2, 'Grimm', 'Kill', 'Wren', 28 * 60),
      order(1, 'Sable', 'Kill', 'Rook', 50 * 60),
    ],
  },
  // Mason: no actions, but locks to bring dawn early.
  2098: {
    actions: [], target_type: 'none', note: false, group: null, locked: false, alive: true,
    players: roster(['Todd', 'Maple', 'Rook', 'Wren', 'Pip', 'Sable'], ['Thistle']), orders: [],
  },
  // Bodyguard: nothing given yet → "Action needed".
  2104: {
    actions: ['Protect'], target_type: 'alive', note: false, group: null, locked: false, alive: true,
    players: roster(['Todd', 'Owlbear', 'Grimm', 'Juniper', 'Pip'], ['Maple']), orders: [],
  },
  // Seer with a note; already given and locked for dawn.
  2095: {
    actions: ['Investigate'], target_type: 'alive', note: true, group: null, locked: true, alive: true,
    players: roster(['Todd', 'Grimm', 'Owlbear', 'Pip', 'Maple'], ['Sable', 'Juniper']),
    orders: [
      order(4, 'Todd', 'Investigate', 'Owlbear', 40, { note: 'Please send the result before dawn' }),
      order(3, 'Todd', 'Investigate', 'Grimm', 25 * 60),
    ],
  },
  // Medium who can raise the dead: by day, today's day kill victim is a choice of its own.
  2107: {
    actions: ['Resurrect'], target_type: 'dead', note: true, group: null, locked: false, alive: true,
    players: roster(['Todd', 'Pip', 'Grimm', 'Maple', 'Rook', 'Sable', 'Juniper'], ['Wren', 'Owlbear']), orders: [],
  },
}
