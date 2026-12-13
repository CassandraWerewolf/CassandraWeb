<?php
// GET /api/signups.php: games in Sign-up, as the site's game lists show them.
//
// "signed" counts the Players rows, as the site's "(12/15)" does; "i_am_in" is true
// when you have signed up as a player. Sends only what mobile/src/api/types.ts
// describes (Signup).
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/../php/game_deadlines.php';

$me = api_start(['GET']);
$uid = (int) $me['id'];

$result = db_query(
  "select g.id, g.thread_id, g.title, g.max_players, g.start_date, g.swf, g.complex,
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
$signups = [];
while ( $g = mysqli_fetch_assoc($result) ) {
  $signups[] = [
    'id' => (int) $g['id'],
    'thread_id' => (int) $g['thread_id'],
    'title' => $g['title'],
    'moderators' => $g['moderators'] === null ? [] : explode("\n", $g['moderators']),
    'signed' => (int) $g['signed'],
    'max_players' => $g['max_players'] === null ? null : (int) $g['max_players'],
    'start_date' => api_time(deadline_datetime($g['start_date'], $tz)),
    'swf' => $g['swf'] === 'Yes',
    'complex' => $g['complex'],
    'i_am_in' => (bool) $g['i_am_in'],
  ];
}
api_send($signups);
