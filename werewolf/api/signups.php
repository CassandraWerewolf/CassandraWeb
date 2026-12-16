<?php
// GET /api/signups.php: games in Sign-up, as the site's game lists show them.
//
// "signed" counts the Players rows, as the site's "(12/15)" does; "i_am_in" is true
// when you have signed up as a player. Sends only what mobile/src/api/types.ts
// describes (Signup).
//
// Standard games send their first dusk and dawn as exact times: dusk at lynch_time
// on the start date (today when the game starts when full or has no date), dawn at
// the first na_deadline after it. The app shows them in BGG time; the full date lets
// it name CST or CDT for that day. Fast games send their day and night lengths.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/../php/game_deadlines.php';

$me = api_start(['GET']);
$uid = (int) $me['id'];

$result = db_query(
  "select g.id, g.thread_id, g.title, g.max_players, g.start_date, g.full_since, g.swf, g.complex,
          g.automod_id, g.deadline_speed, g.lynch_time, g.na_deadline, g.day_length, g.night_length,
          (select count(*) from Players p where p.game_id = g.id) as signed,
          exists(select 1 from Players p where p.game_id = g.id and p.user_id = ?) as i_am_in,
          (select group_concat(u.name order by u.name separator '\\n')
             from Moderators m join Users u on u.id = m.user_id where m.game_id = g.id) as moderators
     from Games g
    where g.status = 'Sign-up'
    order by g.start_date, g.id",
  [$uid]
);

$tz = new DateTimeZone(GAME_TZ);
$now = new DateTimeImmutable('now', $tz);

/** The clock time $seconds after midnight on $day (24h or more rolls onto later days).
 *  Sets the clock, rather than adding seconds, so days when the clocks change stay right. */
function signup_at(DateTimeImmutable $day, int $seconds): DateTimeImmutable {
  $rest = $seconds % 86400;
  return $day->modify('+' . intdiv($seconds, 86400) . ' days')
    ->setTime(intdiv($rest, 3600), intdiv($rest % 3600, 60), $rest % 60);
}

/** A TIME length in whole minutes; null when not set or zero. */
function signup_minutes(?string $value): ?int {
  $seconds = deadline_seconds($value);
  return $seconds ? intdiv($seconds, 60) : null;
}

$signups = [];
while ( $g = mysqli_fetch_assoc($result) ) {
  $start = deadline_datetime($g['start_date'], $tz);
  $fast = $g['deadline_speed'] === 'Fast';

  $dusk = $dawn = null;
  $dusk_s = deadline_seconds($g['lynch_time']);
  $dawn_s = deadline_seconds($g['na_deadline']);
  if ( ! $fast && $dusk_s !== null ) {
    $day = ($g['swf'] === 'Yes' || $start === null) ? $now : $start;
    $dusk = signup_at($day, $dusk_s);
    if ( $dawn_s !== null ) {
      $dawn = signup_at($day, $dawn_s);
      while ( $dawn <= $dusk ) {
        $dawn = $dawn->modify('+1 day');
      }
    }
  }

  $signups[] = [
    'id' => (int) $g['id'],
    'thread_id' => (int) $g['thread_id'],
    'title' => $g['title'],
    'moderators' => $g['moderators'] === null ? [] : explode("\n", $g['moderators']),
    'signed' => (int) $g['signed'],
    'max_players' => $g['max_players'] === null ? null : (int) $g['max_players'],
    'start_date' => api_time(deadline_datetime($g['start_date'], $tz)),
    'swf' => $g['swf'] === 'Yes',
    'full_since' => api_time(deadline_datetime($g['full_since'], $tz)),
    'complex' => $g['complex'],
    'i_am_in' => (bool) $g['i_am_in'],
    'automod' => $g['automod_id'] !== null,
    'deadline_speed' => $fast ? 'Fast' : 'Standard',
    'dusk' => api_time($dusk),
    'dawn' => api_time($dawn),
    'day_minutes' => $fast ? signup_minutes($g['day_length']) : null,
    'night_minutes' => $fast ? signup_minutes($g['night_length']) : null,
  ];
}
api_send($signups);
