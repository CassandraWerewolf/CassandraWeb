import { mdiBabyFaceOutline, mdiCalendarStart, mdiCat, mdiDog, mdiEmoticonDevilOutline, mdiPawOutline, mdiSeatOutline, mdiSkullOutline } from '@mdi/js'
// Sign-up list helpers: sorting, and each complexity level's icon and color.
// Which games are stale is the server's call (Signup.staleReason).
import type { Complexity, Signup } from 'cassy-shared/api'

/** BGG time: the zone the site and database use for every date. */
export const BGG_TZ = 'America/Chicago'

/** How the sign-up list is sorted: by start time or by open seats. */
export type SignupSort = 'start' | 'seats'

/** Open seats, or Infinity when the game has no player limit. */
function openSeats(s: Signup): number {
  return s.maxPlayers === null ? Infinity : s.maxPlayers - s.signed
}

/** Start time for sorting: dated games first, then starts-when-full and undated ones. */
function startKey(s: Signup): number {
  return !s.whenFull && s.startDate ? Date.parse(s.startDate) : Infinity
}

/** The sign-ups sorted by start time or by open seats (fewest first), then by start and id. Leaves `list` as it is. */
export function sortSignups(list: Signup[], by: SignupSort): Signup[] {
  const key = by === 'seats' ? openSeats : startKey
  return [...list].sort((a, b) => key(a) - key(b) || startKey(a) - startKey(b) || a.id - b.id)
}

/**
 * Each complexity level's icon and color, in order, after the full site's pictures
 * (images/<level>_large.png): a face that turns into a wolf and then a skull, in
 * the same colors. High is deep orange, not red: red is kept for "you lead the vote".
 */
export const COMPLEXITY: Record<Complexity, { icon: string; color: string }> = {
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
