// Sign-up list rules the app works out itself from the game's own fields.
import type { Signup } from '@/api/types'

/** BGG time: the zone the site and database use for every date. */
export const BGG_TZ = 'America/Chicago'
/** A game is stale this many calendar days (BGG time) after its start date. */
const STALE_AFTER_DAYS = 3

const bggDay = new Intl.DateTimeFormat('en-CA', { timeZone: BGG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Days between two moments, counted as BGG calendar days (like MySQL datediff). */
function bggDayDiff(later: Date, earlier: Date): number {
  const day = (d: Date) => Date.parse(bggDay.format(d) + 'T00:00:00Z')
  return Math.round((day(later) - day(earlier)) / (24 * 3600 * 1000))
}

/**
 * Stale: a dated game whose start date passed more than STALE_AFTER_DAYS days ago.
 * Starts-when-full and automod games never are. The same rule as the site's front
 * page (werewolf/src/Games/Games.php) and the stale-game job (bin/stale_games.php):
 * keep all three the same.
 */
export function isStale(s: Signup, now = new Date()): boolean {
  if (s.swf || s.automod || !s.start_date) return false
  return bggDayDiff(now, new Date(s.start_date)) > STALE_AFTER_DAYS
}

export type SignupSort = 'start' | 'seats'

/** Open seats, or Infinity when the game has no player limit. */
function openSeats(s: Signup): number {
  return s.max_players === null ? Infinity : s.max_players - s.signed
}

/** Start time for sorting: dated games first, then starts-when-full and undated ones. */
function startKey(s: Signup): number {
  return !s.swf && s.start_date ? Date.parse(s.start_date) : Infinity
}

export function sortSignups(list: Signup[], by: SignupSort): Signup[] {
  const key = by === 'seats' ? openSeats : startKey
  return [...list].sort((a, b) => key(a) - key(b) || startKey(a) - startKey(b) || a.id - b.id)
}

// Complexity levels in order, with icons after the full site's pictures
// (images/<level>_large.png): a face that turns into a wolf and then a skull, in
// the same colours. High is deep orange, not red: red is kept for "you lead the vote".
export const COMPLEXITY: Record<string, { icon: string; color: string }> = {
  Newbie: { icon: 'mdi-baby-face-outline', color: '#42A5F5' },
  Low: { icon: 'mdi-paw-outline', color: '#66BB6A' },
  Medium: { icon: 'mdi-dog', color: '#FFB300' },
  High: { icon: 'mdi-emoticon-devil-outline', color: '#FF7043' },
  Extreme: { icon: 'mdi-skull-outline', color: '#B0BEC5' },
  // Beyond Extreme: named for Kima, who moderated some of the hardest games
  // ever. His avatar was Hobbes, so a tiger-orange cat.
  Kima: { icon: 'mdi-cat', color: '#FB8C00' },
}

/** The sort choices, in the order the sort sheet lists them. */
export const SORTS: { value: SignupSort; title: string; icon: string }[] = [
  { value: 'start', title: 'Soonest start', icon: 'mdi-calendar-start' },
  { value: 'seats', title: 'Fewest seats left', icon: 'mdi-seat-outline' },
]
