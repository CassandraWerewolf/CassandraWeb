// Mockup only: what each game-page editor saves. A save changes the loaded game (so the
// page shows it until the next reload) and reports the request the real site would send
// (stores/mockSave.ts). In phase 5 each of these is one API call, checked by the same
// permission rules as today (moderator, or a level 1-2 admin once the game is Finished).
// The old site did every one of these with a GET to edit_game.php (see the inventory).
import type { Ref } from 'vue'
import { useMockSaveStore } from '@/stores/mockSave'
import type { Complexity } from './frontPage'
import type { GameData, GameInfo, GamePlayer, Replacement, SeatOrders, Tiebreak } from './game'

type Status = GameInfo['status']

/** A game's life, in order. The old status menu offered the current status and the ones after it. */
const LIFE: Status[] = ['Scheduled', 'Sign-up', 'In Progress', 'Finished']

/** Status only moves forward: the current one and the ones after it. */
export function statusChoices(current: Status): Status[] {
  const i = LIFE.indexOf(current)
  return i < 0 ? [current] : LIFE.slice(i)
}

/** The phases a game's status form offers. */
export const PHASES = [
  { value: 'day', title: 'Day' },
  { value: 'night', title: 'Night' },
]

/** "2026-08-18" ⇄ a local Date (what v-date-input works in). */
export function toDate(day: string | null): Date | null {
  if (!day) return null
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}
/** A date as "YYYY-MM-DD" in the browser's zone, or null. */
export function dayOf(date: Date | null): string | null {
  if (!date) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
/** A "YYYY-MM-DD" day moved by `n` days. */
function addDays(day: string, n: number): string {
  const d = toDate(day)!
  d.setDate(d.getDate() + n)
  return dayOf(d)!
}
/** "Aug 18, 2026", as the page shows dates. */
export function showDay(day: string | null): string | null {
  return day ? toDate(day)!.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null
}
/** "14:00" → "2:00 PM", as the page shows deadlines. */
export function showTime(time: string | null): string | null {
  if (!time) return null
  const [h, m] = time.split(':').map(Number)
  return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`
}

/** The dates editor's fields. */
export interface DatesForm {
  start: Date | null
  end: Date | null
  /** "Starts when full" (sign-up only). */
  swf: boolean
  /** Fast games start at a set time: "20:37". */
  time: string | null
}

/** The status editor's fields. */
export interface StatusForm {
  status: Status
  phase: string | null
  day: number | null
}

/** The deadlines editor's fields: dusk and dawn (Standard), or day and night lengths (Fast). */
export interface DeadlinesForm {
  dusk: string | null
  dawn: string | null
  dayLength: string | null
  nightLength: string | null
}

/** One seat, as the seat editor and "Edit all seats" change it. */
export interface SeatForm {
  replacements: { name: string; on: string }[]
  alias: string
  aliasColor: string | null
  roleName: string
  roleType: string
  team: string
  /** null = follows the team's result. */
  result: 'Won' | 'Lost' | null
  /** "" = alive. */
  deathPhase: '' | 'Day' | 'Night'
  deathDay: number | null
  modComment: string
}

/** The seat editor's fields for a player row. */
export function seatForm(p: GamePlayer): SeatForm {
  const dead = p.death_phase === 'Day' || p.death_phase === 'Night'
  return {
    replacements: p.replacements.map((r) => ({ name: r.name, on: r.on })),
    alias: p.alias ?? '',
    aliasColor: p.alias_color,
    roleName: p.role_name ?? '',
    roleType: p.role_type ?? '',
    team: p.team ?? '',
    result: p.result_override,
    deathPhase: dead ? (p.death_phase as 'Day' | 'Night') : '',
    deathDay: dead ? p.death_day : null,
    modComment: p.mod_comment ?? '',
  }
}

/** The request body for a seat: what the API would get. */
function seatBody(f: SeatForm) {
  return {
    replacements: f.replacements,
    alias: f.alias || null,
    alias_color: f.aliasColor,
    role_name: f.roleName,
    role_type: f.roleType,
    team: f.team,
    result: f.result,
    death: f.deathPhase ? { phase: f.deathPhase, day: f.deathDay } : null,
    mod_comment: f.modComment,
  }
}

/** Copies the seat editor's fields onto the loaded player row. */
function applySeat(p: GamePlayer, f: SeatForm) {
  const posts = new Map(p.replacements.map((r) => [r.name, r.posts]))
  p.replacements = f.replacements.map((r): Replacement => ({ ...r, posts: posts.get(r.name) ?? 0 }))
  p.alias = f.alias || null
  p.alias_color = f.aliasColor
  p.role_name = f.roleName
  p.role_type = f.roleType
  p.team = f.team
  p.result_override = f.result
  p.death_phase = f.deathPhase || 'Alive'
  p.death_day = f.deathPhase ? f.deathDay : null
  p.mod_comment = f.modComment
}

/** Randomly Assign Roles: the roles typed in, and the shuffle you saw before saving. */
export interface RoleForm {
  roles: { name: string; hidden: boolean }[]
  /** Who gets which role, from the Shuffle button; null until shuffled (or after a role changes). */
  shuffle: { seat: string; role: string; hidden: boolean }[] | null
}

/** Deals the roles out at random, one per seat (a Fisher-Yates shuffle). */
export function shuffleRoles(seats: string[], roles: RoleForm['roles']): NonNullable<RoleForm['shuffle']> {
  const deck = roles.map((r) => ({ ...r }))
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j]!, deck[i]!]
  }
  return seats.map((seat, i) => ({ seat, role: deck[i]!.name, hidden: deck[i]!.hidden }))
}

/** The vote counter editor's fields. */
export interface TallyForm {
  tiebreak: Tiebreak
  nightfall: boolean
  noKill: boolean
}

/** The alias settings editor's fields. */
export interface AliasForm {
  display: GameInfo['alias_display']
  votes: boolean
  physics: boolean
}

/**
 * Mockup only: the game page's editors' saves. Each changes the loaded game and reports the request the real site would send.
 * @param thread - The game's BGG thread number.
 * @param data - The loaded game page data.
 */
export function useGameEdits(thread: Ref<string>, data: Ref<GameData | null>) {
  const mock = useMockSaveStore()
  const path = (rest = '') => `/api/games/${thread.value}${rest}`
  const seatPath = (name: string) => path(`/players/${encodeURIComponent(name)}`)
  const game = () => data.value!.game
  const put = (rest: string, body: unknown) => mock.saved({ method: 'PUT', path: path(rest), body })
  const seat = (name: string) => data.value!.players.find((p) => p.name === name)!
  const countAlive = () =>
    (data.value!.players_alive = data.value!.players.filter((p) => !p.death_phase || p.death_phase === 'Alive').length)

  return {
    title(title: string) {
      game().title = title.trim()
      put('/title', { title: game().title })
    },
    moderators(names: string[]) {
      const posts = new Map(data.value!.moderators.map((m) => [m.name, m.posts]))
      data.value!.moderators = names.map((name) => ({ name, posts: posts.get(name) ?? 0 }))
      put('/moderators', { moderators: names })
    },
    dates(f: DatesForm) {
      const g = game()
      g.swf = f.swf ? 'Yes' : 'No'
      g.start_day = dayOf(f.start)
      g.end_day = dayOf(f.end)
      g.start = showDay(g.start_day)
      g.end = showDay(g.end_day)
      g.start_time = f.time
      g.end_day_after = g.end_day ? addDays(g.end_day, 1) : g.start_day
      put('/dates', { start: g.start_day, end: g.end_day, starts_when_full: f.swf, start_time: f.time })
    },
    status(f: StatusForm) {
      Object.assign(game(), { status: f.status, phase: f.phase, day: f.day })
      put('/status', f)
    },
    speed(speed: GameInfo['deadline_speed']) {
      game().deadline_speed = speed
      put('/speed', { speed })
    },
    deadlines(f: DeadlinesForm) {
      const g = game()
      Object.assign(g, { dusk: f.dusk, dawn: f.dawn, day_length: f.dayLength, night_length: f.nightLength })
      g.lynch_time = showTime(f.dusk)
      g.na_deadline = showTime(f.dawn)
      put('/deadlines', g.deadline_speed === 'Standard' ? { dusk: f.dusk, dawn: f.dawn } : { day_length: f.dayLength, night_length: f.nightLength })
    },
    maxPlayers(n: number | null) {
      game().max_players = n
      put('/max-players', { max_players: n })
    },
    complexity(c: Complexity | null) {
      game().complex = c
      put('/complexity', { complexity: c })
    },
    winner(w: string) {
      game().winner = w
      put('/winner', { winner: w || null })
    },
    threadId(id: number) {
      game().thread_id = id
      put('/thread', { thread_id: id })
    },
    subThreads(ids: number[]) {
      const titles = new Map(data.value!.sub_threads.map((s) => [s.thread_id, s.title]))
      // The real site reads a new sub-thread's title from BGG.
      data.value!.sub_threads = ids.map((id) => ({ thread_id: id, title: titles.get(id) ?? `BGG thread ${id}` }))
      put('/sub-threads', { thread_ids: ids })
    },
    description(text: string) {
      game().description = text
      put('/description', { description: text })
    },
    addPlayer(name: string) {
      data.value!.players.push({
        name, posts: 0, replacements: [], last_post: null, need_replace: false, alias: null, alias_color: null,
        role_name: null, role_type: null, team: null, result_override: null, death_phase: 'Alive', death_day: null,
        mod_comment: null, user_comment: null, orders: { choices: 'none', description: '', own_text: false, group: '' },
      })
      countAlive()
      mock.saved({ method: 'POST', path: path('/players'), body: { name } })
    },
    removePlayer(name: string) {
      data.value!.players = data.value!.players.filter((p) => p.name !== name)
      countAlive()
      mock.saved({ method: 'DELETE', path: seatPath(name) })
    },
    seat(name: string, f: SeatForm) {
      applySeat(seat(name), f)
      countAlive()
      mock.saved({ method: 'PUT', path: seatPath(name), body: seatBody(f) })
    },
    /** "Edit all seats": one request with every changed seat. */
    seats(changed: Record<string, SeatForm>) {
      for (const [name, f] of Object.entries(changed)) applySeat(seat(name), f)
      countAlive()
      const seats = Object.fromEntries(Object.entries(changed).map(([name, f]) => [name, seatBody(f)]))
      put('/players', { seats })
    },
    // Moderator Controls.
    assignRoles(deal: NonNullable<RoleForm['shuffle']>) {
      for (const d of deal) {
        const p = seat(d.seat)
        // As the old tool: a hidden role goes in the moderator's comment, not the role name.
        if (d.hidden) p.mod_comment = `${p.mod_comment ?? ''} ${d.role}`.trim()
        else p.role_name = d.role
      }
      // The deal you saw is the one saved. (Moderators may set any seat's role by hand anyway.)
      put('/roles', { assignments: deal })
    },
    deleteGame() {
      mock.saved({ method: 'DELETE', path: path() })
    },
    cancelGame() {
      game().status = 'Canceled'
      mock.saved({ method: 'POST', path: path('/cancel') })
    },
    tally(f: TallyForm) {
      const g = game()
      g.auto_vt = f.tiebreak
      data.value!.tiebreak = f.tiebreak
      g.allow_nightfall = f.nightfall ? 'Yes' : 'No'
      g.allow_nolynch = f.noKill ? 'Yes' : 'No'
      // Cassandra then posts the tally rules in the game thread.
      put('/vote-tally', { tiebreak: f.tiebreak, allow_nightfall: f.nightfall, allow_no_kill: f.noKill })
    },
    postTally() {
      mock.saved({ method: 'POST', path: path('/vote-tally/post') })
    },
    missingWarning(hours: number | null) {
      game().missing_hr = hours || null
      put('/settings', { missing_hr: hours || 0 })
    },
    aliases(f: AliasForm) {
      Object.assign(game(), { alias_display: f.display, vote_by_alias: f.votes ? 'Yes' : 'No', phys_by_alias: f.physics ? 'Yes' : 'No' })
      put('/settings', { alias_display: f.display, vote_by_alias: f.votes, phys_by_alias: f.physics })
    },
    orders(seats: Record<string, SeatOrders>) {
      for (const [name, o] of Object.entries(seats)) seat(name).orders = o
      game().game_order = 'on'
      put('/orders/setup', { seats })
    },
    myComment(name: string, text: string) {
      seat(name).user_comment = text
      put('/my-comment', { comment: text })
    },
  }
}

/** The saves {@link useGameEdits} offers. */
export type GameEdits = ReturnType<typeof useGameEdits>
