// The front page's panels: which list each shows, its columns, and where it sits by
// default (the same two columns and order as today's front page).
import type { Column as BaseColumn } from './columns'
import type { FrontPageData, GameRow } from './frontPage'
import { complexityRank } from './frontPage'

/** A front page panel's id. */
export type PanelId =
  | 'myGames'
  | 'inProgressAll'
  | 'inProgressFast'
  | 'inProgressStandard'
  | 'recentlyEnded'
  | 'signupAll'
  | 'signupFast'
  | 'signupStandardDate'
  | 'signupStandardSwf'

/** The front page column a panel sits in. */
export type Side = 'left' | 'right'

/** A front page panel's column. */
export type Column = BaseColumn<PanelRow>

/** A game row plus the fields a panel adds (e.g. "My games" adds the list it came from). */
export type PanelRow = GameRow & {
  list?: string
  /** Fast or Standard, for the panels that mix both. */
  speed?: 'Fast' | 'Standard'
  /** Starts when full (the starts-when-full list doesn't send swf). */
  whenFull?: boolean
}

/** A front page panel: its list, columns, default place and empty text. */
export interface PanelDef {
  id: PanelId
  title: string
  side: Side
  /** Shown by default. */
  shown: boolean
  columns: Column[]
  /** Text when the list is empty. */
  empty: string
  rows: (d: FrontPageData) => PanelRow[]
}

/** A text number for sorting; empty or null sorts first (-1). */
const num = (v: string | null) => (v === null || v === '' ? -1 : Number(v))

/** The game number column. */
const number: Column = { key: 'number', title: '#', shown: true, sortValue: (r) => num(r.number), align: 'end', headerCenter: true }
// Always shown (a panel always says which games it lists); wraps long titles.
const game: Column = { key: 'title', title: 'Game', shown: true, locked: true, wrap: true }
/** The complexity column, sorted simplest first. */
const complexity: Column = { key: 'complex', title: 'Complexity', shown: true, sortValue: (r) => complexityRank(r.complex), align: 'center' }
const players: Column = {
  key: 'players',
  title: 'Players',
  shown: true,
  sortValue: (r) => num(r.num_players) / Math.max(1, num(r.max_players)),
  align: 'center',
}
/** The moderators column. */
const moderator: Column = { key: 'mods', title: 'Moderator', shown: true, sortValue: (r) => r.mods.join(', ').toLowerCase() }
/** The BGG thread column (hidden by default). */
const thread: Column = { key: 'thread_id', title: 'BGG thread', shown: false, sortValue: (r) => num(r.thread_id) }
const dusk: Column = { key: 'lynch_time', title: 'Dusk', shown: true }
const dawn: Column = { key: 'na_deadline', title: 'Dawn', shown: true }
const speed: Column = { key: 'speed', title: 'Speed', shown: true }
/** How many players a sign-up still needs. */
const needs: Column = { key: 'players_needed', title: 'Needs', shown: true, sortValue: (r) => num(r.players_needed), align: 'center' }
/** The start date column; "When full" sorts after every date. */
const start: Column = { key: 'start', title: 'Start Date', shown: true, sortValue: (r) => (isWhenFull(r) ? Number.MAX_SAFE_INTEGER : startTime(r.start)) }
const dayLength: Column = { key: 'day_length', title: 'Day', shown: true }
const nightLength: Column = { key: 'night_length', title: 'Night', shown: true }

/** Every front page panel, in today's default order. */
export const PANELS: PanelDef[] = [
  {
    id: 'myGames',
    title: 'My Games',
    side: 'left',
    shown: true,
    columns: [game, { key: 'list', title: 'Where', shown: true }, dusk, dawn, thread],
    empty: "You aren't in any game right now.",
    rows: (d) => [
      ...tag(d.in_progress_fast, 'In progress'),
      ...tag(d.in_progress_standard, 'In progress'),
      ...tag(d.signup_fast, 'Sign-up'),
      ...tag(d.signup_standard_date, 'Sign-up'),
      ...tag(d.signup_standard_swf, 'Sign-up'),
    ].filter((r) => r.notifications.signed_up),
  },
  {
    id: 'inProgressAll',
    title: 'In Progress (All)',
    side: 'left',
    shown: false,
    columns: [number, game, speed, dusk, dawn, dayLength, nightLength, thread],
    empty: 'No games are running.',
    rows: (d) => [...withSpeed(d.in_progress_fast, 'Fast'), ...withSpeed(d.in_progress_standard, 'Standard')],
  },
  {
    id: 'inProgressFast',
    title: 'In Progress (Fast)',
    side: 'left',
    shown: true,
    columns: [number, game, dayLength, nightLength, thread],
    empty: 'No fast games are running.',
    rows: (d) => d.in_progress_fast,
  },
  {
    id: 'inProgressStandard',
    title: 'In Progress (Standard)',
    side: 'left',
    shown: true,
    columns: [number, game, dusk, dawn, thread],
    empty: 'No standard games are running.',
    rows: (d) => d.in_progress_standard,
  },
  {
    id: 'recentlyEnded',
    title: '10 Most Recently Ended',
    side: 'left',
    shown: true,
    columns: [number, game, thread],
    empty: 'No games have ended yet.',
    rows: (d) => d.recently_ended,
  },
  {
    id: 'signupAll',
    title: 'In Sign-up (All)',
    side: 'right',
    shown: false,
    columns: [complexity, game, speed, players, moderator, start, needs, dusk, dawn, dayLength, nightLength, thread],
    empty: 'No games in sign-up.',
    rows: (d) =>
      [
        ...withSpeed(d.signup_fast, 'Fast'),
        ...withSpeed(d.signup_standard_date, 'Standard'),
        ...withSpeed(d.signup_standard_swf, 'Standard').map((r) => ({ ...r, whenFull: true })),
      ].map((r) => ({ ...r, players_needed: r.players_needed ?? openSeats(r) })),
  },
  {
    id: 'signupFast',
    title: 'In Sign-up (Fast)',
    side: 'right',
    shown: true,
    columns: [complexity, game, players, moderator, start, dayLength, nightLength, thread],
    empty: 'No fast games in sign-up.',
    rows: (d) => d.signup_fast,
  },
  {
    id: 'signupStandardDate',
    title: 'In Sign-up (Standard)',
    side: 'right',
    shown: true,
    columns: [complexity, game, players, moderator, start, dusk, dawn, thread],
    empty: 'No dated games in sign-up.',
    rows: (d) => d.signup_standard_date,
  },
  {
    id: 'signupStandardSwf',
    title: 'In Sign-up (Standard – Starts When Full)',
    side: 'right',
    shown: true,
    columns: [
      complexity,
      game,
      players,
      moderator,
      needs,
      dusk,
      dawn,
      thread,
    ],
    empty: 'No starts-when-full games in sign-up.',
    rows: (d) => d.signup_standard_swf,
  },
]

/** The rows, each tagged with the list it came from (for My Games). */
function tag(rows: GameRow[], list: string): PanelRow[] {
  return rows.map((r) => ({ ...r, list }))
}

/** The rows, each tagged with its speed. */
function withSpeed(rows: GameRow[], speed: 'Fast' | 'Standard'): PanelRow[] {
  return rows.map((r) => ({ ...r, speed }))
}

/** True when a sign-up starts when full. */
export function isWhenFull(r: PanelRow): boolean {
  return !!r.whenFull || r.swf === 'Yes'
}

/** Seats still open, for lists that don't send them. */
function openSeats(r: GameRow): string | null {
  if (r.num_players === null || r.max_players === null) return null
  return String(Math.max(0, Number(r.max_players) - Number(r.num_players)))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * A start date as Games.php formats it ("Dec-20-26", fast games add " 6:00 PM"), as a
 * number to sort on. Mockup only: the API will send ISO times (as the mobile API does).
 */
function startTime(start: string | null): number {
  const m = start?.match(/^(\w{3})-(\d{2})-(\d{2})(?: +(\d{1,2}):(\d{2}) ([AP]M))?/)
  if (!m) return Number.MAX_SAFE_INTEGER - 1
  const [, mon, day, yy, h, min, ampm] = m
  const hour = h ? (Number(h) % 12) + (ampm === 'PM' ? 12 : 0) : 0
  return Date.UTC(2000 + Number(yy), MONTHS.indexOf(mon!), Number(day), hour, Number(min ?? 0))
}

/**
 * A panel's definition.
 * @throws Error for an unknown id.
 */
export function panelDef(id: PanelId): PanelDef {
  const def = PANELS.find((p) => p.id === id)
  if (!def) throw new Error(`Unknown panel ${id}`)
  return def
}
