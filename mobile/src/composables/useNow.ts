import { onScopeDispose, ref } from 'vue'
import { daysBetween, formatClock, formatShortDay } from '@/lib/time'

// One shared 1-second clock for every countdown on screen.
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
let users = 0

/** The shared clock: the time now in milliseconds, updated every second while any component uses it. */
export function useNow() {
  if (users++ === 0) timer = setInterval(() => (now.value = Date.now()), 1000)
  onScopeDispose(() => {
    if (--users === 0) clearInterval(timer)
  })
  return now
}

const HOUR = 3600 * 1000

/** "1d 3h", "5h 12m", "42:30", or "Now". */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Now'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  return `${m}:${String(sec).padStart(2, '0')}`
}

/** 0 → dusk is a day or more away, 1 → dusk is now. Drives the ring. */
export function duskProgress(ms: number): number {
  return 1 - Math.min(Math.max(ms, 0), 24 * HOUR) / (24 * HOUR)
}

/** Whether a time left (in milliseconds) is under an hour and not yet past. */
export const isSoon = (ms: number): boolean => ms > 0 && ms < HOUR

/** Short "time ago" for lists: "now", "4m", "2h", "Yesterday", "Mon", "Dec 3". */
export function formatAgo(iso: string, nowMs = Date.now()): string {
  const mins = Math.floor((nowMs - Date.parse(iso)) / 60000)
  if (mins < 1) return 'now'
  if (mins < 60) return `${mins}m`
  const days = daysBetween(nowMs, iso)
  if (days === 0) return `${Math.floor(mins / 60)}h`
  if (days === 1) return 'Yesterday'
  return formatShortDay(iso, nowMs)
}

/** Clock time for a message: "9:41 AM" (lib/time.ts, in the display zone). */
export { formatClock }
