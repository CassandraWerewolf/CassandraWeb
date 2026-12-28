// The front page's data (step 7.1): GET /api/front (its six lists, the same for
// everyone) and, when logged in, GET /api/front/markers (your markers on those
// games). The helpers below write times as the old front page did (Games.php):
// dusk "6:00 PM", day length "01:30", start date "Dec-20-26".
import type { Complexity as ApiComplexity, Front, FrontMarker } from 'cassy-shared/api'

/** A game's complexity, as its badge shows it. */
export type Complexity = ApiComplexity

/** The complexities a player can filter by, easiest first (Kima, past Extreme, was never offered on the old forms; it sorts last). */
export const COMPLEXITIES: Complexity[] = ['Newbie', 'Low', 'Medium', 'High', 'Extreme']

/**
 * Where a complexity sorts: Newbie first, anything not in {@link COMPLEXITIES} last.
 * @param c - the complexity, or null for none
 * @returns its position, or 99
 */
export function complexityRank(c: Complexity | null): number {
  const i = c ? COMPLEXITIES.indexOf(c) : -1
  return i === -1 ? 99 : i
}

/** A game's markers on the front page; all false when logged out. */
export interface Markers {
  /** You play, played or moderate it. */
  signedUp: boolean
  /** Unread chat in one of your rooms of it. */
  newChat: boolean
  /** A seat in it asks for a replacement. */
  needsReplacement: boolean
  /** One of the 10 most recently ended: how you did (Won, Lost, Other, Unknown or Mod); null otherwise. */
  result: FrontMarker['result']
}

/** No markers (logged out, or a game the markers don't mention). */
export const NO_MARKERS: Markers = { signedUp: false, newChat: false, needsReplacement: false, result: null }

/** What the front page's panels are drawn from. */
export interface FrontData {
  /** The six lists. */
  front: Front
  /** Your markers by game id (empty when logged out). */
  markers: Map<number, Markers>
}

/**
 * Indexes the markers by game, for the panels.
 * @param list - GET /api/front/markers' answer, or undefined when logged out or still loading
 * @returns the markers by game id
 */
export function markersByGame(list: FrontMarker[] | undefined): Map<number, Markers> {
  return new Map(
    (list ?? []).map((m) => [m.gameId, { signedUp: m.signedUp, newChat: m.newChat, needsReplacement: m.needsReplacement, result: m.result }]),
  )
}

/** BGG's clock (US Central), which the front page's times and dates are in. */
const BGG_TZ = 'America/Chicago'

/**
 * A BGG clock time as the old front page wrote it.
 * @param hhmm - "18:00", or null
 * @returns "6:00 PM", or null
 */
export function clock12(hhmm: string | null): string | null {
  if (!hhmm) return null
  const [h, m] = hhmm.split(':').map(Number)
  return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`
}

/**
 * A fast game's day or night length as the old front page wrote it.
 * @param minutes - the length in minutes, or null
 * @returns "01:30" (hours and minutes), or null
 */
export function lengthText(minutes: number | null): string | null {
  if (minutes === null) return null
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/**
 * A sign-up's start as the old front page wrote it, in BGG time.
 * @param iso - the start (UTC ISO), or null
 * @param withTime - add the time of day (fast games)
 * @returns "Dec-20-26" or "Dec-20-26 6:00 PM", or null
 */
export function startText(iso: string | null, withTime: boolean): string | null {
  if (!iso) return null
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: BGG_TZ, month: 'short', day: '2-digit', year: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  )
  const date = `${parts.month}-${parts.day}-${parts.year}`
  return withTime ? `${date} ${parts.hour}:${parts.minute} ${parts.dayPeriod}` : date
}
