// When a game's current phase is due to end (the next dusk by day, the next
// dawn by night), as an exact time. A port of game_next_deadline() from
// werewolf/php/game_deadlines.php, plus the sub-thread fallback from
// werewolf/api/games.php.
//
// The rules the automod scripts use (bin/game_function_sub.pl), in order:
//   1. automod_nextdeadline, when automod has set it;
//   2. Fast games: the last phase change (automod_phase_change) plus the day or
//      night length;
//   3. Standard games: the next lynch_time (by day) or na_deadline (by night).
//      A dusk falls only on the game days in Auto_dusk, when the game has that row.
//
// "BGG time" is US Central with daylight saving, the zone of the server and the
// database (TZ=America/Chicago), so every time stored in the database is read
// as America/Chicago. callProc reads dates as text ('2026-12-16 18:00:00'),
// and times of day as text too ('18:00:00', or '36:00:00' for a long phase).
//
// A deadline that passed less than DEADLINE_GRACE_HOURS ago is still returned
// while the phase hasn't changed: the moderator hasn't posted dusk (or dawn)
// yet, and the apps show "Dusk due" instead of counting down to tomorrow.
//
// Daylight saving, as PHP does it: a time of day that doesn't exist (2:30 AM
// on the spring-forward Sunday) moves an hour later; one that happens twice
// (1:30 AM in November) is the first of the two. A Fast game's length is added
// to the clock (12 hours from 8 PM is 8 AM, even across the November change),
// as automod's ADDTIME() on stored times does. The grace period is clock time
// too, as PHP's modify('-6 hours'): at 7 AM on the spring-forward Sunday it
// reaches back to 1 AM, so a midnight dusk is no longer "due"; when it lands on
// the repeated hour in November it takes the second one, and in the skipped
// hour in March it moves an hour later (Temporal's 'later').

/** BGG time: the zone every time in the database is stored in. */
export const GAME_TZ = 'America/Chicago';
/** How long a passed deadline is still shown as due, while the phase hasn't changed, in hours. */
export const DEADLINE_GRACE_HOURS = 6;

/** The Games columns the rules read (as callProc returns them). */
export interface DeadlineTimes {
  phase: string | null;
  deadline_speed: string | null;
  lynch_time: string | null;
  na_deadline: string | null;
  day_length: string | null;
  night_length: string | null;
  automod_nextdeadline: string | null;
  automod_phase_change: string | null;
}

/** An Auto_dusk row: 1 on the days a dusk may fall. */
export interface DuskDays {
  mon: number | boolean;
  tue: number | boolean;
  wed: number | boolean;
  thu: number | boolean;
  fri: number | boolean;
  sat: number | boolean;
  sun: number | boolean;
}

/** In Temporal's order: dayOfWeek 1 is Monday, 7 is Sunday. */
const WEEK: readonly (keyof DuskDays)[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * The end of the game's current phase, or null when the game has no times set.
 * `days` is its Auto_dusk row, or null when it has none.
 */
export function nextDeadline(game: DeadlineTimes, days: DuskDays | null, now: Temporal.Instant): Temporal.ZonedDateTime | null {
  const zonedNow = now.toZonedDateTimeISO(GAME_TZ);
  const graceStart = zonedNow.toPlainDateTime().subtract({ hours: DEADLINE_GRACE_HOURS })
    .toZonedDateTime(GAME_TZ, { disambiguation: 'later' }).toInstant();
  const night = (game.phase ?? 'day') === 'night';
  const notBefore = (t: Temporal.ZonedDateTime): boolean => Temporal.Instant.compare(t.toInstant(), graceStart) >= 0;

  // 1. Automod has worked it out already.
  const automod = storedDateTime(game.automod_nextdeadline);
  if (automod && notBefore(automod)) return automod;

  // 2. Fast games: a fixed length from the last phase change.
  if ((game.deadline_speed ?? 'Standard') === 'Fast') {
    const start = storedDateTime(game.automod_phase_change);
    const seconds = timeSeconds(night ? game.night_length : game.day_length);
    if (!start || seconds === null || seconds === 0) return null;
    const end = start.toPlainDateTime().add({ seconds }).toZonedDateTime(GAME_TZ);
    return notBefore(end) ? end : null;
  }

  // 3. Standard games: a time of day, on game days only for dusk.
  const seconds = timeSeconds(night ? game.na_deadline : game.lynch_time);
  if (seconds === null) return null;
  let allowed: Set<number> | null = null; // null: every day
  if (!night && days) {
    allowed = new Set(WEEK.flatMap((name, i) => (Number(days[name]) ? [i + 1] : [])));
    if (allowed.size === 0) allowed = null; // a row with no days ticked: treat as every day
  }

  let latestPast: Temporal.ZonedDateTime | null = null;
  const today = zonedNow.toPlainDate();
  for (let offset = -1; offset <= 8; offset++) {
    const day = today.add({ days: offset });
    if (allowed && !allowed.has(day.dayOfWeek)) continue;
    const at = atTimeOfDay(day, seconds);
    if (Temporal.ZonedDateTime.compare(at, zonedNow) <= 0) {
      latestPast = at;
    } else {
      // Due a short while ago and not posted yet: that one, else this next one.
      return latestPast && notBefore(latestPast) ? latestPast : at;
    }
  }
  return null;
}

/**
 * The deadline the apps show for a game: its own, or for a sub-thread with no
 * times of its own, its parent's times in the sub-thread's phase.
 */
export function gameDeadline(
  game: DeadlineTimes,
  days: DuskDays | null,
  parent: { times: DeadlineTimes; days: DuskDays | null } | null,
  now: Temporal.Instant,
): Temporal.ZonedDateTime | null {
  return nextDeadline(game, days, now) ?? (parent ? nextDeadline({ ...parent.times, phase: game.phase }, parent.days, now) : null);
}

/** A time for the API: ISO 8601 in UTC, to the second ("2026-12-12T23:00:00Z"). */
export function apiTime(time: Temporal.ZonedDateTime | Temporal.Instant | null): string | null {
  if (!time) return null;
  const instant = time instanceof Temporal.ZonedDateTime ? time.toInstant() : time;
  return instant.toString({ smallestUnit: 'second' });
}

/** `seconds` after midnight on `day`, in GAME_TZ; past 24 hours runs into the next days (as PHP's setTime). */
function atTimeOfDay(day: Temporal.PlainDate, seconds: number): Temporal.ZonedDateTime {
  const date = day.add({ days: Math.floor(seconds / 86400) });
  const rest = seconds % 86400;
  const time = new Temporal.PlainTime(Math.floor(rest / 3600), Math.floor((rest % 3600) / 60), rest % 60);
  return date.toZonedDateTime({ timeZone: GAME_TZ, plainTime: time });
}

/**
 * A stored datetime in GAME_TZ: as the database writes it ("2026-12-16 18:00:00",
 * Central), or as callProc hands it on ("2026-12-17T00:00:00Z", UTC); null for
 * NULL, zero or invalid dates.
 */
export function storedDateTime(value: string | null): Temporal.ZonedDateTime | null {
  if (value && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(value)) {
    try {
      return Temporal.Instant.from(value).toZonedDateTimeISO(GAME_TZ);
    } catch {
      return null;
    }
  }
  const m = value ? /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(value) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  try {
    return new Temporal.PlainDateTime(y, mo, d, h, mi, s).toZonedDateTime(GAME_TZ);
  } catch {
    return null; // 0000-00-00, or not a real date
  }
}

/** A stored TIME ("18:00:00", "36:00:00") in seconds; null for NULL or a negative time. */
export function timeSeconds(value: string | null): number | null {
  const m = value ? /^(\d+):(\d\d)(?::(\d\d))?/.exec(value) : null;
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
}
