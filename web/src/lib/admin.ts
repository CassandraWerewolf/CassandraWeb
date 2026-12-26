// The admin pages (step 7.7): level words and dates.
import type { Level } from 'cassy-shared/api'

/** Each level in words, as the admin pages show it. */
export const LEVEL_TEXT: Record<Level, string> = { 0: 'Blocked', 1: 'Admin', 2: 'Staff', 3: 'Player' }

/** The levels an admin may set, most common first. */
export const LEVEL_CHOICES: { value: Level; title: string }[] = [
  { value: 3, title: 'Player' },
  { value: 2, title: 'Staff (sees Finished games\' roles, adds Wolf of the Week)' },
  { value: 1, title: 'Admin (all admin pages)' },
  { value: 0, title: 'Blocked (signed out at their next page; can\'t log in)' },
]

/**
 * A stored time as a date, "2026-12-25".
 * @param iso - the UTC ISO time, or null
 * @returns the date, or an empty string
 */
export const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '')
