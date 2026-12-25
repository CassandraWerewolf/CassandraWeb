// Times on screen, all in one time zone.
//
// The API sends exact moments as ISO 8601 in UTC ("2026-12-16T17:31:35Z"). They are
// shown in `displayZone`: BGG time (America/Chicago, BGG_TZ in lib/signups.ts) unless
// the player picks their phone's own zone in Settings (components/SettingsDrawer.vue).
// Everything that shows a clock time or decides which day a moment falls on goes
// through here, so that one switch changes them all, day breaks included.
//
// The clock (12- or 24-hour) is a setting too, 12-hour unless changed: iOS doesn't
// tell web pages about its "24-Hour Time" switch, only the region; 'auto' would
// follow the region's habit.
import { ref } from 'vue'
import { BGG_TZ } from './signups'

/** An IANA zone such as 'America/Chicago', or undefined for the phone's own zone. */
export const displayZone = ref<string | undefined>(BGG_TZ)

/** 'auto': the region's habit (12-hour in the US); 'h12': 9:41 PM; 'h23': 21:41. */
export const hourCycle = ref<'auto' | 'h12' | 'h23'>('h12')

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(options: Intl.DateTimeFormatOptions, locale?: string): Intl.DateTimeFormat {
  const zone = displayZone.value
  const cycle = options.hour && hourCycle.value !== 'auto' ? hourCycle.value : undefined
  const key = `${locale}|${zone}|${cycle}|${JSON.stringify(options)}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...options, timeZone: zone, hourCycle: cycle })
    formatters.set(key, f)
  }
  return f
}

const at = (t: string | number | Date): Date => (t instanceof Date ? t : new Date(t))

/** Clock time: "9:41 AM". */
export const formatClock = (t: string | number | Date): string =>
  formatter({ hour: 'numeric', minute: '2-digit' }).format(at(t))

/** Clock time with its zone, where the zone isn't obvious: "6:00 PM CST". */
export const formatClockZone = (t: string | number | Date): string =>
  formatter({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at(t))

/** The calendar day a moment falls on, as "2026-12-16". Equal keys mean the same day. */
export const dayKey = (t: string | number | Date): string =>
  formatter({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA').format(at(t))

/** Whole calendar days from `earlier`'s day to `later`'s day (0 = same day). */
export function daysBetween(later: string | number | Date, earlier: string | number | Date): number {
  const midnight = (t: string | number | Date) => Date.parse(`${dayKey(t)}T00:00:00Z`)
  return Math.round((midnight(later) - midnight(earlier)) / 86400000)
}

/** A day heading: "Today", "Yesterday", or "Monday, Dec 14". */
export function dayLabel(t: string | number | Date, now: number = Date.now()): string {
  const diff = daysBetween(t, now)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  return formatter({ weekday: 'long', month: 'short', day: 'numeric' }).format(at(t))
}

/** A short day for lists: "Mon" within the last week, else "Dec 3". */
export function formatShortDay(t: string | number | Date, now: number = Date.now()): string {
  const options: Intl.DateTimeFormatOptions =
    daysBetween(now, t) < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }
  return formatter(options).format(at(t))
}
