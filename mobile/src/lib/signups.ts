import { mdiBabyFaceOutline, mdiCalendarStart, mdiCat, mdiDog, mdiEmoticonDevilOutline, mdiPawOutline, mdiSeatOutline, mdiSkullOutline } from '@mdi/js'
// Sign-up list rules the app works out itself from the game's own fields.
import type { Signup } from '@/api/types'

/** BGG time: the zone the site and database use for every date. */
export const BGG_TZ = 'America/Chicago'
/** A game is stale this many calendar days (BGG time) after its start date. */
const STALE_AFTER_DAYS = 3
/** A starts-when-full game is stale this many days after it filled up, if not started. */
const FULL_STALE_DAYS = 30
/** A starts-when-full game is stale this many days after it was created, if not full. */
const OPEN_STALE_DAYS = 365

const bggDay = new Intl.DateTimeFormat('en-CA', { timeZone: BGG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Days between two moments, counted as BGG calendar days (like MySQL datediff). */
function bggDayDiff(later: Date, earlier: Date): number {
  const day = (d: Date) => Date.parse(bggDay.format(d) + 'T00:00:00Z')
  return Math.round((day(later) - day(earlier)) / (24 * 3600 * 1000))
}

/** More than `days` BGG calendar days since `when`; false when there is no date. */
function olderThan(when: string | null, days: number, now: Date): boolean {
  return when !== null && bggDayDiff(now, new Date(when)) > days
}

/**
 * Stale: a dated game whose start date passed more than STALE_AFTER_DAYS days ago;
 * or a starts-when-full game that has been full for more than FULL_STALE_DAYS days,
 * or not full more than OPEN_STALE_DAYS days after it was created (its start date
 * is its creation day). Automod games never are. The same rule as the site's
 * werewolf/php/stale.php, which the front page and the stale-game job use: keep
 * the two the same.
 */
export function isStale(s: Signup, now = new Date()): boolean {
  if (s.automod) return false
  if (!s.swf) return olderThan(s.start_date, STALE_AFTER_DAYS, now)
  const full = s.max_players !== null && s.signed >= s.max_players
  return full ? olderThan(s.full_since, FULL_STALE_DAYS, now) : olderThan(s.start_date, OPEN_STALE_DAYS, now)
}

/** How the sign-up list is sorted: by start time or by open seats. */
export type SignupSort = 'start' | 'seats'

/** Open seats, or Infinity when the game has no player limit. */
function openSeats(s: Signup): number {
  return s.max_players === null ? Infinity : s.max_players - s.signed
}

/** Start time for sorting: dated games first, then starts-when-full and undated ones. */
function startKey(s: Signup): number {
  return !s.swf && s.start_date ? Date.parse(s.start_date) : Infinity
}

/** The sign-ups sorted by start time or by open seats (fewest first), then by start and id. Leaves `list` as it is. */
export function sortSignups(list: Signup[], by: SignupSort): Signup[] {
  const key = by === 'seats' ? openSeats : startKey
  return [...list].sort((a, b) => key(a) - key(b) || startKey(a) - startKey(b) || a.id - b.id)
}

// Complexity levels in order, with icons after the full site's pictures
// (images/<level>_large.png): a face that turns into a wolf and then a skull, in
// the same colors. High is deep orange, not red: red is kept for "you lead the vote".
export const COMPLEXITY: Record<string, { icon: string; color: string }> = {
  Newbie: { icon: mdiBabyFaceOutline, color: '#42A5F5' },
  Low: { icon: mdiPawOutline, color: '#66BB6A' },
  Medium: { icon: mdiDog, color: '#FFB300' },
  High: { icon: mdiEmoticonDevilOutline, color: '#FF7043' },
  Extreme: { icon: mdiSkullOutline, color: '#B0BEC5' },
  // Beyond Extreme: named for Kima, who moderated some of the hardest games
  // ever. His avatar was Hobbes, so a tiger-orange cat.
  Kima: { icon: mdiCat, color: '#FB8C00' },
}

/** The sort choices, in the order the sort sheet lists them. */
export const SORTS: { value: SignupSort; title: string; icon: string }[] = [
  { value: 'start', title: 'Soonest start', icon: mdiCalendarStart },
  { value: 'seats', title: 'Fewest seats left', icon: mdiSeatOutline },
]
