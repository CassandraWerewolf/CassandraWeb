<?php
// test_api_chat_phases.php: the mobile app's Day/Night labels (werewolf/api/chat_phases.php),
// run against the real data in the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_api_chat_phases.php
//
// It picks a room in a game In Progress with no phase log yet, a member of it and
// a player from outside, adds a few Game_day_log rows for the game, and calls the
// endpoint over HTTPS as each (temporary logins, api_test_lib.php). If the data has
// a sub-thread room, it checks the fallback to the main game's log too.
// cleanup() deletes every log row it added, even after a failure.
//
// Needs sql/migrations/2026-12-game-day-log.sql. CASSY_ROOT and CASSY_URL: see api_test_lib.php.

include_once __DIR__ . '/api_test_lib.php';

echo "Chat phases API ($base)\n";

if ( ! one("show columns from Game_day_log like 'article_id'") ) {
  exit("Run sql/migrations/2026-12-game-day-log.sql first.\n");
}

$added = [];  // Game_day_log ids this test made

function cleanup(): void {
  global $added;
  if ( $added ) {
    db_query('delete from Game_day_log where id in (' . implode(',', array_map('intval', $added)) . ')');
  }
}
register_shutdown_function('cleanup');

/** Add a log row (Central time, as the collector writes them). */
function add_phase(int $game_id, string $phase, int $day, string $central): void {
  global $added;
  db_query('insert into Game_day_log (game_id, phase, day, change_time) values (?, ?, ?, ?)', [$game_id, $phase, $day, $central]);
  $added[] = (int) one('select last_insert_id() as id')['id'];
}

/** A member who may log in (levels 1-3), other than Cassandra. */
const MEMBER = "select cu.user_id from Chat_users cu join Users u on u.id = cu.user_id
                 where cu.room_id = ? and u.level in ('1', '2', '3') and cu.user_id <> 306
                   and coalesce(cu.lock, 'Off') <> 'On' order by cu.user_id limit 1";

// --- A room in a game In Progress, with no log of its own ----------------------------
$room = one("select r.id, r.game_id from Chat_rooms r join Games g on g.id = r.game_id
              where g.status = 'In Progress'
                and not exists(select 1 from Game_day_log l where l.game_id = g.id)
                and exists(select 1 from Chat_users cu join Users u on u.id = cu.user_id
                            where cu.room_id = r.id and u.level in ('1', '2', '3') and cu.user_id <> 306)
              order by r.id desc limit 1");
if ( ! $room ) {
  exit("No room in a game In Progress with a member and no phase log.\n");
}
[$rid, $gid] = [(int) $room['id'], (int) $room['game_id']];
$member = (int) one(MEMBER, [$rid])['user_id'];
// A regular player with no tie to the game: not in the room, not a player, not a moderator.
$outsider = (int) one("select u.id from Users u where u.level = '3' and u.id <> 306
    and not exists(select 1 from Chat_users cu where cu.user_id = u.id and cu.room_id = ?)
    and not exists(select 1 from Players_all pa where pa.user_id = u.id and pa.game_id = ?)
    and not exists(select 1 from Moderators m where m.user_id = u.id and m.game_id = ?)
    order by u.id limit 1", [$rid, $gid, $gid])['id'];
echo "Room $rid (game $gid): member $member, outsider $outsider\n\n";

// Central times; December is CST (UTC-6), July is CDT (UTC-5).
add_phase($gid, 'night', 0, '2026-12-13 20:00:00');
add_phase($gid, 'day', 1, '2026-12-14 08:02:00');
add_phase($gid, 'night', 1, '2026-12-14 18:05:30');
add_phase($gid, 'day', 2, '2027-07-01 08:00:00');
$want = [
  ['phase' => 'day', 'day' => 1, 'started_at' => '2026-12-14T14:02:00Z'],
  ['phase' => 'night', 'day' => 1, 'started_at' => '2026-12-15T00:05:30Z'],
  ['phase' => 'day', 'day' => 2, 'started_at' => '2027-07-01T13:00:00Z'],
];

$mine = login_as($member);
[$s, $j, $raw] = call("/api/chat_phases.php?room_id=$rid", $mine);
check('member: 200', $s === 200, "got $s: $raw");
check('member: the phases, oldest first, in UTC (CST and CDT), without Night 0', $j === $want, $raw);
check('member: only phase, day and started_at', $j && array_keys($j[0]) === ['phase', 'day', 'started_at']);
no_ids_check('member', $raw);

[$s] = call("/api/chat_phases.php?room_id=$rid", login_as($outsider));
check("outsider: refused (403), as for the room's messages", $s === 403, "got $s");
[$s2] = call("/api/chat_messages.php?room_id=$rid", login_as($outsider));
check('outsider: refused the messages too (same rule)', $s2 === 403, "got $s2");

[$s] = call('/api/chat_phases.php', $mine);
check('no room_id: 400', $s === 400, "got $s");
[$s] = call("/api/chat_phases.php?room_id=$rid", null);
check('not logged in: refused', $s === 401, "got $s");
[$s] = call('/api/chat_phases.php?room_id=999999999', $mine);
check('a room that does not exist: 403, like one you cannot read', $s === 403, "got $s");

// --- A sub-thread uses its main game's log, unless it has its own ----------------------
$sub = one("select r.id, g.id as game_id, g.parent_game_id from Chat_rooms r join Games g on g.id = r.game_id
             join Games p on p.id = g.parent_game_id
            where g.status = 'Sub-Thread' and p.status = 'In Progress'
              and not exists(select 1 from Game_day_log l where l.game_id in (g.id, p.id))
              and exists(select 1 from Chat_users cu join Users u on u.id = cu.user_id
                          where cu.room_id = r.id and u.level in ('1', '2', '3') and cu.user_id <> 306)
            limit 1");
if ( $sub ) {
  [$srid, $sgid, $pgid] = [(int) $sub['id'], (int) $sub['game_id'], (int) $sub['parent_game_id']];
  $sub_member = login_as((int) one(MEMBER, [$srid])['user_id']);
  add_phase($pgid, 'day', 1, '2026-12-14 08:02:00');
  [$s, $j, $raw] = call("/api/chat_phases.php?room_id=$srid", $sub_member);
  check("sub-thread $sgid: the main game's phases", $s === 200 && $j === [$want[0]], $raw);
  add_phase($sgid, 'night', 1, '2026-12-14 18:05:30');
  [$s, $j, $raw] = call("/api/chat_phases.php?room_id=$srid", $sub_member);
  check("sub-thread $sgid: its own phases once it has some", $s === 200 && $j === [$want[1]], $raw);
} else {
  echo "  skip  no sub-thread room under a game In Progress in this data\n";
}

cleanup();
$left = one('select count(*) as n from Game_day_log where game_id = ?', [$gid])['n'];
check('the log rows are removed', (int) $left === 0);
$added = [];

finish();
