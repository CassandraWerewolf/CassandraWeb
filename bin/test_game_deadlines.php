<?php
// test_game_deadlines.php: checks game_next_deadline() (werewolf/php/game_deadlines.php)
// with fixed dates. No database needed. In the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_game_deadlines.php

include_once '/var/www/html/php/game_deadlines.php';

$pass = 0;
$fail = 0;

/** $now is BGG (Central) time; $want is UTC ("...Z") or null. */
function check(string $label, array $game, ?array $days, string $now, ?string $want): void {
  global $pass, $fail;
  $game += [
    'phase' => 'day', 'deadline_speed' => 'Standard', 'lynch_time' => null, 'na_deadline' => null,
    'day_length' => null, 'night_length' => null, 'automod_nextdeadline' => null,
    'automod_phase_change' => '0000-00-00 00:00:00',
  ];
  $got = api_time(game_next_deadline($game, $days, new DateTimeImmutable($now, new DateTimeZone(GAME_TZ))));
  if ( $got === $want ) {
    $pass++;
    printf("  ok    %s\n", $label);
  } else {
    $fail++;
    printf("  FAIL  %s\n        want %s, got %s\n", $label, $want ?? 'null', $got ?? 'null');
  }
}

$std = ['lynch_time' => '18:00:00', 'na_deadline' => '08:00:00'];
$mwf = ['mon' => 1, 'tue' => 0, 'wed' => 1, 'thu' => 0, 'fri' => 1, 'sat' => 0, 'sun' => 0];

echo "== game_next_deadline\n";
echo "-- Standard games (6 PM BGG dusk, 8 AM dawn; December is CST, UTC-6)\n";
check('day, before dusk: today 6 PM', $std, null, '2026-12-16 12:00', '2026-12-17T00:00:00Z');
check('day, dusk 1 hour ago, not posted: still today (Dusk due)', $std, null, '2026-12-16 19:00', '2026-12-17T00:00:00Z');
check('day, dusk exactly 6 hours ago: still today', $std, null, '2026-12-17 00:00', '2026-12-17T00:00:00Z');
check('day, dusk over 6 hours ago: tomorrow', $std, null, '2026-12-17 00:01', '2026-12-18T00:00:00Z');
check('night, evening: dawn tomorrow 8 AM', ['phase' => 'night'] + $std, null, '2026-12-16 22:00', '2026-12-17T14:00:00Z');
check('night, dawn 2 hours ago, not posted: Dawn due', ['phase' => 'night'] + $std, null, '2026-12-17 10:00', '2026-12-17T14:00:00Z');
check('dusk at 1:30 AM, evening before: tonight after midnight', ['lynch_time' => '01:30:00'], null, '2026-12-16 22:00', '2026-12-17T07:30:00Z');
check('no dusk time set: none', ['na_deadline' => '08:00:00'], null, '2026-12-16 12:00', null);
check('no dawn time set, at night: none', ['phase' => 'night', 'lynch_time' => '18:00:00'], null, '2026-12-16 22:00', null);

echo "-- game days (Auto_dusk Mon, Wed, Fri)\n";
check('Wed noon: Wed 6 PM', $std, $mwf, '2026-12-16 12:00', '2026-12-17T00:00:00Z');
check('Thu noon: Fri 6 PM', $std, $mwf, '2026-12-17 12:00', '2026-12-19T00:00:00Z');
check('Fri 7 PM, not posted: Fri (Dusk due)', $std, $mwf, '2026-12-18 19:00', '2026-12-19T00:00:00Z');
check('Sat 10 AM: Mon 6 PM', $std, $mwf, '2026-12-19 10:00', '2026-12-22T00:00:00Z');
check('game days do not apply to dawn', ['phase' => 'night'] + $std, $mwf, '2026-12-19 22:00', '2026-12-20T14:00:00Z');
check('row with no days ticked: every day', $std, array_map(fn() => 0, $mwf), '2026-12-19 10:00', '2026-12-20T00:00:00Z');

echo "-- daylight saving (US: 2027-03-14 and 2026-11-01)\n";
check('Sat 13 Mar, CST: 6 PM is 00:00Z', $std, null, '2027-03-13 12:00', '2027-03-14T00:00:00Z');
check('Sun 14 Mar, CDT: 6 PM is 23:00Z', $std, null, '2027-03-14 12:00', '2027-03-14T23:00:00Z');
check('Sat 31 Oct, CDT, evening: dawn Sun 8 AM CST', ['phase' => 'night'] + $std, null, '2026-10-31 22:00', '2026-11-01T14:00:00Z');

echo "-- automod and Fast games\n";
check('automod next deadline in the future: that', ['automod_nextdeadline' => '2026-12-17 09:15:00'] + $std, null, '2026-12-16 12:00', '2026-12-17T15:15:00Z');
check('automod deadline 1 hour ago: that (due)', ['automod_nextdeadline' => '2026-12-16 11:00:00'] + $std, null, '2026-12-16 12:00', '2026-12-16T17:00:00Z');
check('automod deadline a day old: ignored, Standard rule', ['automod_nextdeadline' => '2026-12-15 09:00:00'] + $std, null, '2026-12-16 12:00', '2026-12-17T00:00:00Z');
$fast = ['deadline_speed' => 'Fast', 'day_length' => '36:00:00', 'night_length' => '12:00:00', 'automod_phase_change' => '2026-12-16 10:00:00'];
check('Fast, day of 36 hours', $fast, null, '2026-12-16 12:00', '2026-12-18T04:00:00Z');
check('Fast, night of 12 hours', ['phase' => 'night'] + $fast, null, '2026-12-16 12:00', '2026-12-17T04:00:00Z');
check('Fast, ended over 6 hours ago: none', ['phase' => 'night'] + $fast, null, '2026-12-17 05:00', null);
check('Fast, no phase change recorded: none', ['automod_phase_change' => '0000-00-00 00:00:00'] + $fast, null, '2026-12-16 12:00', null);

echo "== $pass passed, $fail failed\n";
exit($fail === 0 ? 0 : 1);
