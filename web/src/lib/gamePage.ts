// The game page's display rules on real data (step 7.2): dates in BGG time, the
// players table's rows, and who gets which column. What a viewer may see is
// decided on the server (roles, aliases and comments come back null when hidden);
// this file only lays out what came back.
import type { GameSeat, GameSummary } from 'cassy-shared/api'
import type { CalendarGame } from '@/lib/calendar'

/** BGG's clock: US Central. */
const BGG_TZ = 'America/Chicago'

/**
 * A day in BGG time, as the calendar links want it.
 * @param iso - A UTC ISO time.
 * @returns "2026-08-18"
 */
export function bggDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BGG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

/**
 * A date as the old game page wrote it, in BGG time.
 * @param iso - A UTC ISO time, or null.
 * @returns "Aug 18, 2026", or "?" for none.
 */
export function longDate(iso: string | null): string {
  if (!iso) return '?'
  return new Intl.DateTimeFormat('en-US', { timeZone: BGG_TZ, month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso))
}

/**
 * A time as the posts pages write it, in BGG time.
 * @param iso - A UTC ISO time.
 * @returns "Thu Dec 18, 2026 6:02 PM"
 */
export function postedText(iso: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: BGG_TZ, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  )
  return `${p.weekday} ${p.month} ${p.day}, ${p.year} ${p.hour}:${p.minute} ${p.dayPeriod}`
}

/** The day after a "YYYY-MM-DD" day (all-day calendar events end the next morning). */
function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** "Starts When Full": a game in Sign-up that starts once its list fills. */
export function startsWhenFull(g: GameSummary): boolean {
  return g.status === 'Sign-up' && g.startsWhenFull
}

/**
 * The game's dates line: "Starts When Full", or "Aug 18, 2026 to Sep 4, 2026".
 * @param g - The game's summary.
 */
export function datesText(g: GameSummary): string {
  return startsWhenFull(g) ? 'Starts When Full' : `${longDate(g.startDate)} to ${longDate(g.endDate)}`
}

/**
 * The game as a calendar event; none until it has both dates (and not "Starts When Full").
 * @param g - The game's summary.
 */
export function calendarGame(g: GameSummary): CalendarGame | null {
  const end = g.calendarEnd ?? g.endDate
  if (!g.startDate || !end || !g.threadId || startsWhenFull(g)) return null
  return { title: g.title, thread_id: g.threadId, start_day: bggDay(g.startDate), end_day_after: nextDay(bggDay(end)) }
}

const WEEKDAYS: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }

/**
 * The days a game runs on, as the old page listed them.
 * @param days - The game's days, or null (every day).
 * @returns "Mon, Wed, Fri", or null.
 */
export function gameDaysText(days: GameSummary['gameDays']): string | null {
  return days && days.length ? days.map((d) => WEEKDAYS[d]).join(', ') : null
}

/** A replacement as the players table shows it: "(replaced by X (12 posts) on D1)". */
export interface ReplacementCell {
  id: number
  name: string
  posts: number
  /** "D1" or "N2": the day or night they came in; '' if not recorded. */
  on: string
}

/** One row of the players table: what came back for a seat, laid out. */
export interface SeatRow {
  /** The seat's id (the table's row key). */
  id: number
  /** The first player (who signed up). */
  name: string
  userId: number
  ownPosts: number
  /** The whole seat's posts, replacements included. */
  posts: number
  replacements: ReplacementCell[]
  needReplace: boolean
  /** You hold this seat now. */
  holding: boolean
  /** You hold or held it. */
  mine: boolean
  alive: boolean
  alias: string
  aliasColor: string | null
  roleName: string
  roleType: string
  team: string
  override: 'Won' | 'Lost' | null
  death: string
  /** Day 3 before Night 3 before Day 4; the living last. */
  deathOrder: number
  /** The moderator's comment, cleaned HTML (empty unless you may see it). */
  comment: string
  missing: boolean
  /** Your own comment on this seat (cleaned HTML), or null. */
  myComment: string | null
}

/** A seat is alive while it has no death recorded. */
export function seatAlive(s: GameSeat): boolean {
  return !s.deathPhase || s.deathPhase === 'Alive'
}

/**
 * The players table's rows.
 * @param seats - The seats as the server sent them.
 * @param me - Your user id, or null logged out.
 */
export function seatRows(seats: GameSeat[], me: number | null): SeatRow[] {
  return seats.map((s) => {
    const [first, ...later] = s.holders
    const current = s.holders[s.holders.length - 1]
    const alive = seatAlive(s)
    return {
      id: s.seatId,
      name: first?.name ?? '?',
      userId: first?.id ?? 0,
      ownPosts: first?.posts ?? 0,
      posts: s.holders.reduce((sum, h) => sum + h.posts, 0),
      replacements: later.map((h) => ({ id: h.id, name: h.name, posts: h.posts, on: h.period && h.number !== null ? `${h.period[0]}${h.number}` : '' })),
      needReplace: s.needReplace,
      holding: me !== null && current?.id === me,
      mine: s.mine,
      alive,
      alias: s.alias ?? '',
      aliasColor: s.aliasColor,
      roleName: s.roleName ?? '',
      roleType: s.roleType ?? '',
      team: s.side ?? '',
      override: s.resultOverride,
      death: alive ? 'Alive' : `${s.deathPhase} ${s.deathDay ?? ''}`.trim(),
      deathOrder: alive ? Number.MAX_SAFE_INTEGER : (s.deathDay ?? 0) * 2 + (s.deathPhase === 'Night' ? 1 : 0),
      comment: s.modComment ?? '',
      missing: s.missing,
      myComment: s.myComment,
    }
  })
}

/**
 * Whether you get the Notes column (Todd, 2026-12-25; moderators and guests, 2026-12-29):
 * you may keep notes in the game (a seat holder now, a moderator or a guest: you.canNote),
 * and it is In Progress (or Finished, read-only, when you wrote any). The server enforces
 * the same rule; this only decides whether to draw the column.
 * @param g - The game's summary.
 * @param hasNotes - You have notes in this game.
 */
export function showsNotes(g: GameSummary, hasNotes: boolean): boolean {
  if (!g.you.canNote) return false
  return g.effectiveStatus === 'In Progress' || (g.effectiveStatus === 'Finished' && hasNotes)
}
