// The front page's panels: which list each shows, its columns, and where it sits by
// default (the same two columns and order as today's front page). Rows are the API's
// games (GET /api/front) with your markers on them (GET /api/front/markers).
import type { FrontGame, FrontSignup, Person } from 'cassy-shared/api'
import type { Column as BaseColumn } from './columns'
import { complexityRank, NO_MARKERS, type Complexity, type FrontData, type Markers } from './frontPage'

/** The front page's panels, by id (saved layouts name them). */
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

/** The front page's two columns. */
export type Side = 'left' | 'right'

/** A panel's column. */
export type Column = BaseColumn<PanelRow>

/** One game in a panel: a running, ended or sign-up game, in one shape. */
export interface PanelRow {
  id: number
  /** The game's number; sign-ups have none yet. */
  number: number | null
  /** The BGG thread its page is addressed by; null for a sign-up with no thread yet. */
  threadId: number | null
  title: string
  complex: Complexity | null
  /** Fast or Standard. */
  speed: 'Fast' | 'Standard'
  /** Sign-ups: starts when full (no start date shown). */
  whenFull: boolean
  /** Sign-ups: the start (UTC ISO). */
  startDate: string | null
  /** Standard games: dusk and dawn, BGG clock times ("18:00"). */
  dusk: string | null
  dawn: string | null
  /** Fast games: the day and night lengths in minutes. */
  dayMinutes: number | null
  nightMinutes: number | null
  /** Sign-ups: how many have signed up, and the limit. */
  players: number | null
  maxPlayers: number | null
  moderators: Person[]
  /** Ended games: the side that won; null otherwise. */
  winner: FrontGame['winner']
  markers: Markers
  /** "My games": the list it came from. */
  list?: string
}

/** A panel: what it lists and how. */
export interface PanelDef {
  id: PanelId
  title: string
  side: Side
  /** Shown by default. */
  shown: boolean
  columns: Column[]
  /** Text when the list is empty. */
  empty: string
  /** Its rows, in the order the server gave them. */
  rows: (d: FrontData) => PanelRow[]
}

/**
 * Seats still open in a sign-up.
 * @param r - the game
 * @returns the seats left, or null without a limit
 */
export function seatsLeft(r: PanelRow): number | null {
  return r.players === null || r.maxPlayers === null ? null : Math.max(0, r.maxPlayers - r.players)
}

const number: Column = { key: 'number', title: '#', shown: true, sortValue: (r) => r.number ?? -1, align: 'end', headerCenter: true }
// Always shown (a panel always says which games it lists); wraps long titles.
const game: Column = { key: 'title', title: 'Game', shown: true, locked: true, wrap: true }
const complexity: Column = { key: 'complex', title: 'Complexity', shown: true, sortValue: (r) => complexityRank(r.complex), align: 'center' }
const players: Column = {
  key: 'players',
  title: 'Players',
  shown: true,
  sortValue: (r) => (r.players ?? -1) / Math.max(1, r.maxPlayers ?? 1),
  align: 'center',
}
const moderator: Column = { key: 'moderators', title: 'Moderator', shown: true, sortValue: (r) => r.moderators.map((m) => m.name).join(', ').toLowerCase() }
const thread: Column = { key: 'threadId', title: 'BGG thread', shown: false, sortValue: (r) => r.threadId ?? -1 }
const dusk: Column = { key: 'dusk', title: 'Dusk', shown: true, sortValue: (r) => r.dusk ?? '' }
const dawn: Column = { key: 'dawn', title: 'Dawn', shown: true, sortValue: (r) => r.dawn ?? '' }
const speed: Column = { key: 'speed', title: 'Speed', shown: true }
const needs: Column = { key: 'needs', title: 'Needs', shown: true, sortValue: (r) => seatsLeft(r) ?? -1, align: 'center' }
// "When full" sorts after every date.
const start: Column = { key: 'startDate', title: 'Start Date', shown: true, sortValue: (r) => (r.whenFull ? '~' : (r.startDate ?? '}')) }
const dayLength: Column = { key: 'dayMinutes', title: 'Day', shown: true, sortValue: (r) => r.dayMinutes ?? -1 }
const nightLength: Column = { key: 'nightMinutes', title: 'Night', shown: true, sortValue: (r) => r.nightMinutes ?? -1 }
const winner: Column = { key: 'winner', title: 'Winner', shown: true, sortValue: (r) => r.winner ?? '' }
// Your result: hidden until you turn it on (empty when logged out).
const result: Column = { key: 'result', title: 'Result', shown: false, sortValue: (r) => r.markers.result ?? '' }

/** Every panel, in the default order. */
export const PANELS: PanelDef[] = [
  {
    id: 'myGames',
    title: 'My Games',
    side: 'left',
    shown: true,
    columns: [game, { key: 'list', title: 'Where', shown: true }, dusk, dawn, thread],
    empty: "You aren't in any games right now.",
    rows: (d) =>
      [
        ...tag(running(d.front.inProgressFast, 'Fast', d), 'In progress'),
        ...tag(running(d.front.inProgressStandard, 'Standard', d), 'In progress'),
        ...tag(signups(d.front.signupFast, 'Fast', d), 'Sign-up'),
        ...tag(signups(d.front.signupStandard, 'Standard', d), 'Sign-up'),
        ...tag(signups(d.front.signupWhenFull, 'Standard', d), 'Sign-up'),
      ].filter((r) => r.markers.signedUp),
  },
  {
    id: 'inProgressAll',
    title: 'In Progress (All)',
    side: 'left',
    shown: false,
    columns: [number, game, speed, dusk, dawn, dayLength, nightLength, thread],
    empty: 'No games are running.',
    rows: (d) => [...running(d.front.inProgressFast, 'Fast', d), ...running(d.front.inProgressStandard, 'Standard', d)],
  },
  {
    id: 'inProgressFast',
    title: 'In Progress (Fast)',
    side: 'left',
    shown: true,
    columns: [number, game, dayLength, nightLength, thread],
    empty: 'No fast games are running.',
    rows: (d) => running(d.front.inProgressFast, 'Fast', d),
  },
  {
    id: 'inProgressStandard',
    title: 'In Progress (Standard)',
    side: 'left',
    shown: true,
    columns: [number, game, dusk, dawn, thread],
    empty: 'No standard games are running.',
    rows: (d) => running(d.front.inProgressStandard, 'Standard', d),
  },
  {
    id: 'recentlyEnded',
    title: '10 Most Recently Ended',
    side: 'left',
    shown: true,
    columns: [number, game, winner, result, thread],
    empty: 'No games have ended yet.',
    rows: (d) => running(d.front.recentlyEnded, 'Standard', d),
  },
  {
    id: 'signupAll',
    title: 'In Sign-up (All)',
    side: 'right',
    shown: false,
    columns: [complexity, game, speed, players, moderator, start, needs, dusk, dawn, dayLength, nightLength, thread],
    empty: 'No games in sign-up.',
    rows: (d) => [
      ...signups(d.front.signupFast, 'Fast', d),
      ...signups(d.front.signupStandard, 'Standard', d),
      ...signups(d.front.signupWhenFull, 'Standard', d),
    ],
  },
  {
    id: 'signupFast',
    title: 'In Sign-up (Fast)',
    side: 'right',
    shown: true,
    columns: [complexity, game, players, moderator, start, needs, dayLength, nightLength, thread],
    empty: 'No fast games in sign-up.',
    rows: (d) => signups(d.front.signupFast, 'Fast', d),
  },
  {
    id: 'signupStandardDate',
    title: 'In Sign-up (Standard)',
    side: 'right',
    shown: true,
    columns: [complexity, game, players, moderator, start, needs, dusk, dawn, thread],
    empty: 'No dated games in sign-up.',
    rows: (d) => signups(d.front.signupStandard, 'Standard', d),
  },
  {
    id: 'signupStandardSwf',
    title: 'In Sign-up (Standard – Starts When Full)',
    side: 'right',
    shown: true,
    columns: [complexity, game, players, moderator, needs, dusk, dawn, thread],
    empty: 'No starts-when-full games in sign-up.',
    rows: (d) => signups(d.front.signupWhenFull, 'Standard', d),
  },
]

function tag(rows: PanelRow[], list: string): PanelRow[] {
  return rows.map((r) => ({ ...r, list }))
}

/** Running or ended games as panel rows (no complexity badge, as the old panels). */
function running(games: FrontGame[], speed: 'Fast' | 'Standard', d: FrontData): PanelRow[] {
  return games.map((g) => ({
    id: g.id,
    number: g.number,
    threadId: g.threadId,
    title: g.title,
    complex: null,
    speed,
    whenFull: false,
    startDate: null,
    dusk: g.dusk,
    dawn: g.dawn,
    dayMinutes: g.dayMinutes,
    nightMinutes: g.nightMinutes,
    players: null,
    maxPlayers: null,
    moderators: g.moderators,
    winner: g.winner,
    markers: d.markers.get(g.id) ?? NO_MARKERS,
  }))
}

/** Sign-ups as panel rows. */
function signups(games: FrontSignup[], speed: 'Fast' | 'Standard', d: FrontData): PanelRow[] {
  return games.map((g) => ({
    id: g.id,
    number: null,
    threadId: g.threadId,
    title: g.title,
    complex: g.complex,
    speed,
    whenFull: g.whenFull,
    startDate: g.startDate,
    dusk: g.dusk,
    dawn: g.dawn,
    dayMinutes: g.dayMinutes,
    nightMinutes: g.nightMinutes,
    players: g.players,
    maxPlayers: g.maxPlayers,
    moderators: g.moderators,
    winner: null,
    markers: d.markers.get(g.id) ?? NO_MARKERS,
  }))
}

/**
 * One panel's definition.
 * @param id - the panel
 * @returns its definition
 * @throws Error for an id no panel has (a stale saved layout)
 */
export function panelDef(id: PanelId): PanelDef {
  const def = PANELS.find((p) => p.id === id)
  if (!def) throw new Error(`Unknown panel ${id}`)
  return def
}
