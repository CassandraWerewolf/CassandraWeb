<?php
// game_deadlines.php: when a game's current phase is due to end (the next dusk by
// day, the next dawn by night), as an exact time.
//
// The site itself only shows "Dusk: 6 PM BGG"; the mobile app needs a countdown,
// so this works it out with the rules the automod scripts use
// (bin/game_function_sub.pl):
//   1. automod_nextdeadline, when automod has set it;
//   2. "Fast" games: the last phase change (automod_phase_change) plus the day or
//      night length;
//   3. "Standard" games: the next lynch_time (by day) or na_deadline (by night). A
//      dusk falls only on the game days in Auto_dusk, when the game has that row.
//
// "BGG time" is US Central with daylight saving (zone S in Timezones), the same
// zone as the server and database (TZ=America/Chicago), so every time stored in the
// database is read as America/Chicago.
//
// A deadline that passed less than DEADLINE_GRACE_HOURS ago is still returned while
// the phase hasn't changed: the moderator hasn't posted dusk (or dawn) yet, and the
// app shows "Dusk due" instead of counting down to tomorrow.

const GAME_TZ = 'America/Chicago';
const DEADLINE_GRACE_HOURS = 6;

/**
 * The end of the game's current phase, or null when the game has no times set.
 *
 * @param array $game  Games row: phase, deadline_speed, lynch_time, na_deadline,
 *                     day_length, night_length, automod_nextdeadline, automod_phase_change
 * @param array|null $days Auto_dusk row (mon .. sun as 0/1), or null when there is none
 */
function game_next_deadline(array $game, ?array $days, DateTimeImmutable $now): ?DateTimeImmutable {
  $tz = new DateTimeZone(GAME_TZ);
  $now = $now->setTimezone($tz);
  $grace_start = $now->modify('-' . DEADLINE_GRACE_HOURS . ' hours');
  $night = ($game['phase'] ?? 'day') === 'night';

  // 1. Automod has worked it out already.
  $next = deadline_datetime($game['automod_nextdeadline'] ?? null, $tz);
  if ( $next !== null && $next >= $grace_start ) {
    return $next;
  }

  // 2. Fast games: a fixed length from the last phase change.
  if ( ($game['deadline_speed'] ?? 'Standard') === 'Fast' ) {
    $start = deadline_datetime($game['automod_phase_change'] ?? null, $tz);
    $seconds = deadline_seconds($game[$night ? 'night_length' : 'day_length'] ?? null);
    if ( $start === null || $seconds === null || $seconds === 0 ) {
      return null;
    }
    $end = $start->modify("+$seconds seconds");
    return $end >= $grace_start ? $end : null;
  }

  // 3. Standard games: a time of day, on game days only for dusk.
  $seconds = deadline_seconds($game[$night ? 'na_deadline' : 'lynch_time'] ?? null);
  if ( $seconds === null ) {
    return null;
  }
  $allowed = null; // null: every day
  if ( ! $night && $days !== null ) {
    $allowed = [];
    foreach ( ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as $n => $name ) {
      if ( ! empty($days[$name]) ) {
        $allowed[] = $n; // 0 = Sunday, as date('w')
      }
    }
    if ( $allowed === [] ) {
      $allowed = null; // a row with no days ticked: treat as every day
    }
  }

  $latest_past = null;
  $today = $now->setTime(0, 0);
  for ( $offset = -1; $offset <= 8; $offset++ ) {
    $day = $today->modify(($offset >= 0 ? '+' : '') . $offset . ' days');
    if ( $allowed !== null && ! in_array((int) $day->format('w'), $allowed, true) ) {
      continue;
    }
    $at = $day->setTime(intdiv($seconds, 3600), intdiv($seconds % 3600, 60), $seconds % 60);
    if ( $at <= $now ) {
      $latest_past = $at;
    } else {
      // Due a short while ago and not posted yet: that one, else this next one.
      return ($latest_past !== null && $latest_past >= $grace_start) ? $latest_past : $at;
    }
  }
  return null;
}

/** "Y-m-d H:i:s" from the database as a time in $tz; null for NULL or zero dates. */
function deadline_datetime(?string $value, DateTimeZone $tz): ?DateTimeImmutable {
  if ( $value === null || $value === '' || str_starts_with($value, '0000-00-00') ) {
    return null;
  }
  $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', substr($value, 0, 19), $tz);
  return $dt === false ? null : $dt;
}

/** A TIME value ("18:00:00", "36:00:00") in seconds; null for NULL. */
function deadline_seconds(?string $value): ?int {
  if ( $value === null || ! preg_match('/^(\d+):(\d\d)(?::(\d\d))?/', $value, $m) ) {
    return null;
  }
  return (int) $m[1] * 3600 + (int) $m[2] * 60 + (int) ($m[3] ?? 0);
}

/** A time for the JSON API: ISO 8601 in UTC, e.g. "2026-12-12T23:00:00Z". */
function api_time(?DateTimeImmutable $time): ?string {
  return $time?->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
}
