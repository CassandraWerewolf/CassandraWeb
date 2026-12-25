// "Add to calendar" for a game: an all-day event from its start to its end, as the old
// add_game_link() (google_calendar_functions.php) made it. Two ways: Google Calendar's
// event template link, and an .ics file (RFC 5545) for Apple Calendar, Outlook and the
// rest, made here in the browser. Nothing is stored.

/** The site's address, for links in calendar events. */
export const SITE = 'https://cassandrawerewolf.com'

/** A game as a calendar event needs it. */
export interface CalendarGame {
  title: string
  thread_id: number
  /** "2026-08-18" */
  start_day: string
  /** The day after the last day, "2026-09-05" (all-day events end the next morning). */
  end_day_after: string
}

/** A "YYYY-MM-DD" day as "YYYYMMDD". */
const ymd = (day: string) => day.replaceAll('-', '')
/** The game's page on our site. */
const gameUrl = (g: CalendarGame) => `${SITE}/game/${g.thread_id}`

/** Google Calendar's "create event" page, filled in (its current address for the old link). */
export function googleCalendarUrl(g: CalendarGame): string {
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: g.title,
    dates: `${ymd(g.start_day)}/${ymd(g.end_day_after)}`,
    details: gameUrl(g),
    sprop: `website:${SITE}`,
  })
  return `https://calendar.google.com/calendar/render?${query}`
}

/** Text in an .ics value: backslash, semicolon, comma and line breaks escaped. */
function icsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Lines longer than 75 bytes continue on the next line after a space (RFC 5545 3.1). */
function fold(line: string): string {
  const bytes = new TextEncoder()
  const parts: string[] = []
  let current = ''
  for (const ch of line) {
    const limit = parts.length ? 74 : 75
    if (bytes.encode(current + ch).length > limit) {
      parts.push(current)
      current = ch
    } else current += ch
  }
  parts.push(current)
  return parts.join('\r\n ')
}

/** The game as an .ics calendar with one all-day event. */
export function icsFor(g: CalendarGame, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Cassandra Werewolf//Game calendar//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:game-${g.thread_id}@cassandrawerewolf.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(g.start_day)}`,
      `DTEND;VALUE=DATE:${ymd(g.end_day_after)}`,
      `SUMMARY:${icsText(g.title)}`,
      `DESCRIPTION:${icsText(gameUrl(g))}`,
      `URL:${gameUrl(g)}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  )
}

/** A file name from the title: "Heroes Are Overrated.ics". */
export function icsFileName(g: CalendarGame): string {
  const safe = g.title.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${safe || `game-${g.thread_id}`}.ics`
}
