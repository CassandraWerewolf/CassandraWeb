// When a game's physics orders are processed (Physics_processing, set on the
// setup page): the time slots of each schedule, on the game clock
// (America/Chicago, as the database stores last_run).
//
//   15mins / 30mins  every quarter or half hour, at the minute set (mod 15 / 30)
//   hourly           every hour at the minute set
//   2hourly          every even hour at the minute set
//   7daily           every day at the hour and minute set
//   5daily           Monday to Friday at the hour and minute set
//   immediate        no slots: orders are carried out when they're given
//
// A schedule is due when its latest slot is after its last run: the jobs
// service then runs it once for that slot, however many slots it missed
// (inventory: werewolf/process_physics.php, which drifted: it added the
// period to the last run, skipped the first day of a daily run and ran the
// weekday runs on Sundays).

import { GAME_TZ } from '../games/deadlines.ts';

/** How often a kind of physics order is processed (see the list above). */
export type Frequency = '7daily' | '5daily' | 'hourly' | '2hourly' | '30mins' | '15mins' | 'immediate';

/** One schedule: its frequency, the minute, and the hour (daily runs only). */
export interface PhysicsScheduleRow {
  frequency: Frequency;
  minute: number;
  hour: number | null;
}

/** The furthest a slot can be from now: a weekend plus a day. */
const MAX_MINUTES = 4 * 24 * 60;

/** True when the game-clock time `t` is one of the schedule's slots. */
function matches(s: PhysicsScheduleRow, t: Temporal.PlainDateTime): boolean {
  switch (s.frequency) {
    case '15mins':
      return t.minute % 15 === s.minute % 15;
    case '30mins':
      return t.minute % 30 === s.minute % 30;
    case 'hourly':
      return t.minute === s.minute;
    case '2hourly':
      return t.minute === s.minute && t.hour % 2 === 0;
    case '7daily':
      return t.minute === s.minute && t.hour === s.hour;
    case '5daily':
      return t.minute === s.minute && t.hour === s.hour && t.dayOfWeek <= 5;
    case 'immediate':
      return false;
  }
}

/** The game clock's time now, to the minute. */
export function gameClock(now: Temporal.Instant = Temporal.Now.instant()): Temporal.PlainDateTime {
  return now.toZonedDateTimeISO(GAME_TZ).toPlainDateTime().round({ smallestUnit: 'minute', roundingMode: 'floor' });
}

/** The latest slot at or before `now` (game clock); null for immediate. */
export function latestSlot(s: PhysicsScheduleRow, now: Temporal.PlainDateTime): Temporal.PlainDateTime | null {
  let t = now.round({ smallestUnit: 'minute', roundingMode: 'floor' });
  for (let i = 0; i <= MAX_MINUTES; i++, t = t.subtract({ minutes: 1 })) {
    if (matches(s, t)) return t;
  }
  return null;
}

/** The first slot after `now` (game clock); null for immediate. */
export function nextSlot(s: PhysicsScheduleRow, now: Temporal.PlainDateTime): Temporal.PlainDateTime | null {
  let t = now.round({ smallestUnit: 'minute', roundingMode: 'floor' }).add({ minutes: 1 });
  for (let i = 0; i <= MAX_MINUTES; i++, t = t.add({ minutes: 1 })) {
    if (matches(s, t)) return t;
  }
  return null;
}

/** A slot as the database stores it: 'YYYY-MM-DD HH:MM:SS'. */
export function slotText(t: Temporal.PlainDateTime): string {
  return t.toString({ smallestUnit: 'second' }).replace('T', ' ');
}

/** A slot as the API sends times: UTC, ISO. */
export function slotInstant(t: Temporal.PlainDateTime): string {
  return t.toZonedDateTime(GAME_TZ, { disambiguation: 'later' }).toInstant().toString();
}

/** The slot to run now, or null when the schedule isn't due (`lastRun`: 'YYYY-MM-DD HH:MM:SS' or null). */
export function dueSlot(s: PhysicsScheduleRow, lastRun: string | null, now: Temporal.PlainDateTime): string | null {
  const slot = latestSlot(s, now);
  if (!slot) return null;
  const text = slotText(slot);
  return lastRun === null || text > lastRun.slice(0, 19) ? text : null;
}
