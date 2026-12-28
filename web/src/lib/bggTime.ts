// BGG time (US Central, the clock BGG's forums show) for the moderator forms: a
// moderator types a day and a clock time as BGG shows them, and the API takes UTC.

/** The time zone BGG's clock follows. */
export const BGG_TZ = 'America/Chicago'

/** How far the BGG clock is from UTC at an instant, in minutes (-300 in summer, -360 in winter). */
function bggOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BGG_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'))
  return Math.round((asUtc - at.getTime()) / 60_000)
}

/**
 * A day and clock time on BGG's clock, as a UTC ISO time for the API.
 *
 * @param day - The day, `YYYY-MM-DD`.
 * @param clock - The BGG clock time, `HH:MM` (24-hour); midnight when left out.
 * @returns The same instant in UTC (`…Z`). In the hour a clock change skips, the time after it.
 */
export function bggToUtc(day: string, clock = '00:00'): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const [hh, mm] = clock.split(':').map(Number) as [number, number]
  const wall = Date.UTC(y, m - 1, d, hh, mm)
  // The offset at the wall time read as UTC is right except within hours of a clock
  // change; a second pass with the offset found settles it.
  let utc = wall - bggOffsetMinutes(new Date(wall)) * 60_000
  utc = wall - bggOffsetMinutes(new Date(utc)) * 60_000
  return new Date(utc).toISOString()
}

/**
 * A UTC time as its day and clock time on BGG's clock, for filling a form.
 *
 * @param iso - A UTC ISO time.
 * @returns The BGG day (`YYYY-MM-DD`) and clock time (`HH:MM`, 24-hour).
 */
export function utcToBgg(iso: string): { day: string; clock: string } {
  const at = new Date(iso)
  const local = new Date(at.getTime() + bggOffsetMinutes(at) * 60_000).toISOString()
  return { day: local.slice(0, 10), clock: local.slice(11, 16) }
}

/**
 * Today's day on BGG's clock.
 *
 * @param now - The current time (tests pass one).
 * @returns `YYYY-MM-DD`.
 */
export function bggToday(now = new Date()): string {
  return utcToBgg(now.toISOString()).day
}

/**
 * A day as typed ("YYYY-MM-DD") to a local Date at midnight, which is what Vuetify's
 * v-date-input works in.
 * @param day - The day, or null.
 * @returns The Date, or null.
 */
export function toDate(day: string | null): Date | null {
  if (!day) return null
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

/**
 * A Date from v-date-input back to "YYYY-MM-DD", read in the browser's zone.
 * @param date - The Date, or null.
 * @returns The day, or null.
 */
export function dayOf(date: Date | null): string | null {
  if (!date) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
