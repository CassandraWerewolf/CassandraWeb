<?php
// test_api_chat.php: the permission matrix and leak check for the mobile app's chat
// API (werewolf/api/chat_rooms.php, chat_messages.php), run against the real data
// in the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_api_chat.php
//
// It picks real users for each row of the matrix (docs/mobile-phase-2-plan.md),
// logs in as each one with a temporary token, calls the endpoints over HTTPS, and
// deletes those tokens when it starts and when it finishes. Nothing else in the
// database changes (a blocked user's token is deleted by the API itself).
//
// Users.level is an enum of the strings '0'-'3': compare it with strings (level = 0
// would compare the enum's position, not its value).
//
// Expected answers are worked out here with SQL of its own, not with the
// functions the endpoints use, so a mistake in those shows up as a failure.
//
// CASSY_ROOT: the site's code (default /var/www/html). CASSY_URL: where it is
// served (default https://localhost; the VM's certificate isn't checked).

$root = getenv('CASSY_ROOT') ?: '/var/www/html';
$base = rtrim(getenv('CASSY_URL') ?: 'https://localhost', '/');
include_once "$root/php/db.php";
dbConnect();

const HIDDEN = '<!-- invis -->';
const PAGE = 100;

$pass = 0;
$fail = 0;
// Test logins last exactly TEST_LOGIN_SECONDS (the site's own last 30 or 365 days),
// so ones left by a run that was cut short can be found and deleted.
const TEST_LOGIN_SECONDS = 3601;
const DELETE_TEST_LOGINS = 'delete from Remember_tokens where persistent = 0 and timestampdiff(second, created, expires) = ' . TEST_LOGIN_SECONDS;
db_query(DELETE_TEST_LOGINS);
register_shutdown_function(fn() => db_query(DELETE_TEST_LOGINS));

function check(string $label, bool $ok, string $detail = ''): bool {
  global $pass, $fail;
  $ok ? $pass++ : $fail++;
  printf("  %s  %s%s\n", $ok ? 'ok  ' : 'FAIL', $label, $ok || $detail === '' ? '' : "\n        $detail");
  return $ok;
}

/** @return list<array<string, mixed>> */
function rows(string $sql, array $params = []): array {
  $result = db_query($sql, $params);
  $out = [];
  while ( $result instanceof mysqli_result && ($row = mysqli_fetch_assoc($result)) ) {
    $out[] = $row;
  }
  return $out;
}

function one(string $sql, array $params = []): ?array {
  return rows($sql, $params)[0] ?? null;
}

/** A login cookie for $uid, made the way php/auth.php makes them. */
function login_as(int $uid): string {
  $selector = bin2hex(random_bytes(8));
  $validator = bin2hex(random_bytes(32));
  db_query("insert into Remember_tokens (user_id, selector, validator_hash, persistent, expires, created)
            values (?, ?, ?, 0, now() + interval ? second, now())", [$uid, $selector, hash('sha256', $validator), TEST_LOGIN_SECONDS]);
  return "$selector.$validator";
}

/** @return array{0: int, 1: mixed, 2: string} status, decoded JSON, raw body */
function call(string $path, ?string $cookie, string $method = 'GET'): array {
  global $base;
  $headers = ['X-Cassy-Request: 1'];
  if ( $cookie !== null ) {
    $headers[] = "Cookie: __Host-cassy_auth=$cookie";
  }
  $context = stream_context_create([
    'http' => ['method' => $method, 'header' => implode("\r\n", $headers), 'ignore_errors' => true, 'timeout' => 60],
    'ssl' => ['verify_peer' => false, 'verify_peer_name' => false],
  ]);
  $raw = (string) @file_get_contents($base . $path, false, $context);
  $status = isset($http_response_header[0]) && preg_match('/ (\d{3})/', $http_response_header[0], $m) ? (int) $m[1] : 0;
  return [$status, json_decode($raw, true), $raw];
}

/** Every key anywhere in $data. */
function all_keys(mixed $data): array {
  if ( ! is_array($data) ) {
    return [];
  }
  $keys = [];
  foreach ( $data as $k => $v ) {
    if ( is_string($k) ) {
      $keys[$k] = true;
    }
    $keys += array_flip(all_keys($v));
  }
  return array_keys($keys);
}

/** Games In Progress, or sub-threads whose main game is. */
const RUNNING = "(g.status = 'In Progress' or (g.status = 'Sub-Thread' and exists(
  select 1 from Games p where p.id = g.parent_game_id and p.status = 'In Progress')))";

/** The rooms $uid is a member of in running games, with their read windows. */
function member_rooms(int $uid): array {
  $out = [];
  foreach ( rows("select r.id, r.game_id, cu.open, coalesce(cu.close, now()) as close, cu.last_view
                    from Chat_users cu join Chat_rooms r on r.id = cu.room_id join Games g on g.id = r.game_id
                   where cu.user_id = ? and " . RUNNING, [$uid]) as $r ) {
    $out[(int) $r['id']] = $r;
  }
  return $out;
}

/** The leak check on one answer: no user ids, no hidden marker, no real name behind an alias. */
function leak_check(string $who, string $raw, array $room_ids): void {
  $data = json_decode($raw, true);
  $bad_keys = array_intersect(all_keys($data), ['user_id', 'uid', 'original_id']);
  check("$who: no user ids", $bad_keys === [], 'keys: ' . implode(', ', $bad_keys));
  check("$who: no hidden-member marker", ! str_contains($raw, 'invis'));
  if ( $room_ids === [] ) {
    return;
  }
  // Real names of members who use an alias, in the rooms this answer covers.
  $in = implode(',', array_map('intval', $room_ids));
  $hidden_names = array_column(rows("select distinct u.name from Chat_users cu join Users u on u.id = cu.user_id
      where cu.room_id in ($in) and coalesce(cu.alias, '') not in ('', ?) and cu.alias <> u.name
        and u.name not in (select coalesce(c2.alias, u2.name) from Chat_users c2 join Users u2 on u2.id = c2.user_id where c2.room_id in ($in))", [HIDDEN]), 'name');
  $shown = [];
  array_walk_recursive($data, function ($v, $k) use (&$shown) {
    if ( $k === 'name' && is_string($v) ) {
      $shown[$v] = true;
    }
  });
  $leaked = array_values(array_filter($hidden_names, fn($n) => isset($shown[$n])));
  check("$who: no real names behind aliases", $leaked === [], 'shown: ' . implode(', ', $leaked));
}

/** Check a user's room list against their memberships, and each room's unread count and last message. */
function check_rooms(string $who, int $uid, array $rooms, array $must_include = []): void {
  $member = member_rooms($uid);
  $mod_games = array_map('intval', array_column(rows('select game_id from Moderators where user_id = ?', [$uid]), 'game_id'));
  $ids = array_map(fn($r) => (int) $r['id'], $rooms);
  $stray = array_filter($rooms, fn($r) => ! isset($member[(int) $r['id']]) && ! in_array((int) $r['game_id'], $mod_games, true));
  check("$who: lists only their rooms (and their games' rooms as moderator)", $stray === [],
    'extra rooms: ' . implode(', ', array_map(fn($r) => $r['id'], $stray)));
  $missing = array_diff($must_include, $ids);
  check("$who: lists every room expected", $missing === [], 'missing: ' . implode(', ', $missing));

  $wrong_unread = [];
  $outside = [];
  $nonmember = [];
  foreach ( $rooms as $r ) {
    $id = (int) $r['id'];
    if ( isset($member[$id]) ) {
      $w = $member[$id];
      $want = (int) one("select count(*) as n from Chat_messages where room_id = ? and post_time > ?
                           and post_time >= ? and post_time <= ?", [$id, $w['last_view'], $w['open'], $w['close']])['n'];
      if ( $want !== (int) $r['unread_count'] ) {
        $wrong_unread[] = "$id: $r[unread_count] (want $want)";
      }
      if ( $r['last_message'] !== null ) {
        $in = one('select 1 as ok from Chat_messages where id = ? and room_id = ? and post_time >= ? and post_time <= ?',
          [$r['last_message']['id'], $id, $w['open'], $w['close']]);
        if ( ! $in ) {
          $outside[] = $id;
        }
      }
    } elseif ( $r['unread_count'] !== 0 || $r['can_post'] !== false || $r['cannot_post_reason'] !== 'not_member' ) {
      $nonmember[] = $id;
    }
  }
  check("$who: unread counts match", $wrong_unread === [], implode('; ', $wrong_unread));
  check("$who: last messages are inside the read window", $outside === [], 'rooms: ' . implode(', ', $outside));
  check("$who: rooms they aren't in have no unread count and can't be posted in", $nonmember === [], 'rooms: ' . implode(', ', $nonmember));
}

/** Check one room's messages for a member: only their window, newest page, and paging back. */
function check_messages(string $who, int $uid, string $cookie, int $room_id, ?array $window): void {
  [$status, $msgs, $raw] = call("/api/chat_messages.php?room_id=$room_id", $cookie);
  if ( ! check("$who: room $room_id messages answer 200", $status === 200 && is_array($msgs), "status $status: " . substr($raw, 0, 200)) ) {
    return;
  }
  leak_check("$who room $room_id", $raw, [$room_id]);
  $where = $window ? 'and post_time >= ? and post_time <= ?' : '';
  $params = $window ? [$room_id, $window['open'], $window['close']] : [$room_id];
  $want = array_map('intval', array_column(array_reverse(rows("select id from Chat_messages where room_id = ? $where order by id desc limit " . PAGE, $params)), 'id'));
  $got = array_map(fn($m) => (int) $m['id'], $msgs);
  check("$who: room $room_id gives the newest " . count($want) . ' messages ' . ($window ? 'in their window' : 'of the whole room'),
    $got === $want, 'got ' . count($got) . ', first ids ' . implode(',', array_slice($got, 0, 3)));
  $mine = array_filter($msgs, fn($m) => $m['from'] === 'me');
  $mine_ok = $mine === [] || (int) one('select count(*) as n from Chat_messages where user_id = ? and id in (' .
      implode(',', array_map(fn($m) => (int) $m['id'], $mine)) . ')', [$uid])['n'] === count($mine);
  check("$who: room $room_id marks only their own posts as theirs", $mine_ok);
  $times_ok = array_reduce($msgs, fn($ok, $m) => $ok && preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', (string) $m['post_time']), true);
  check("$who: room $room_id times are UTC", $times_ok);

  if ( count($want) === PAGE ) {
    [$s2, $older] = call("/api/chat_messages.php?room_id=$room_id&before=$got[0]", $cookie);
    $older_ids = is_array($older) ? array_map(fn($m) => (int) $m['id'], $older) : [];
    $want_older = array_map('intval', array_column(array_reverse(rows("select id from Chat_messages where room_id = ? $where and id < ? order by id desc limit " . PAGE, array_merge($params, [$got[0]]))), 'id'));
    check("$who: room $room_id pages back with before=", $s2 === 200 && $older_ids === $want_older);
  }
}

echo "Chat API permission matrix ($base)\n";

// --- Fixtures from the real data -------------------------------------------
$game = one("select g.id, g.title from Games g join Chat_rooms r on r.game_id = g.id join Chat_users cu on cu.room_id = r.id
              where g.status = 'In Progress' group by g.id order by count(*) desc limit 1");
if ( ! $game ) {
  exit("No game In Progress with chat rooms in this database.\n");
}
$gid = (int) $game['id'];
$game_rooms = array_map('intval', array_column(rows('select id from Chat_rooms where game_id = ?', [$gid]), 'id'));
echo "Game $gid ({$game['title']}), " . count($game_rooms) . " rooms\n";

$seat = "select pa.user_id from Players_all pa join Players p on p.game_id = pa.game_id and p.user_id = pa.original_id
          join Games g on g.id = pa.game_id
         where pa.type in ('player', 'replacement') and %s and " . RUNNING . "
           and exists(select 1 from Chat_users cu join Chat_rooms r on r.id = cu.room_id where cu.user_id = pa.user_id and r.game_id = pa.game_id)
         order by pa.game_id = $gid desc limit 1";
$alive = one(sprintf($seat, "coalesce(p.death_phase, '') in ('', 'Alive')"));
$dead = one(sprintf($seat, "coalesce(p.death_phase, '') not in ('', 'Alive')"));
$replaced = one("select pa.user_id from Players_all pa join Games g on g.id = pa.game_id
                  where pa.type = 'replaced' and " . RUNNING . "
                    and exists(select 1 from Chat_users cu join Chat_rooms r on r.id = cu.room_id where cu.user_id = pa.user_id and r.game_id = pa.game_id)
                  limit 1");
$mod = one('select user_id from Moderators where game_id = ? and user_id <> 306 limit 1', [$gid]);
$not_in_game = "u.id not in (select user_id from Players_all where game_id = $gid)
                and u.id not in (select user_id from Moderators where game_id = $gid)";
$outsider = one("select u.id as user_id from Users u where u.level = '3' and $not_in_game limit 1");
$admin = one("select u.id as user_id from Users u where u.level in ('1', '2') and $not_in_game limit 1");
$blocked = one("select id as user_id from Users where level = '0' limit 1");
$finished_room = one("select r.id from Chat_rooms r join Games g on g.id = r.game_id
                       where g.status = 'Finished' and exists(select 1 from Chat_messages m where m.room_id = r.id)
                       order by r.id desc limit 1");

// --- Logged out ---------------------------------------------------------------
echo "\nLogged out\n";
[$s, $j] = call('/api/chat_rooms.php', null);
check('rooms: 401 logged_out', $s === 401 && ($j['error'] ?? '') === 'logged_out', "status $s");
[$s, $j] = call("/api/chat_messages.php?room_id={$game_rooms[0]}", null);
check('messages: 401 logged_out', $s === 401 && ($j['error'] ?? '') === 'logged_out', "status $s");

// --- Blocked --------------------------------------------------------------------
echo "\nBlocked user\n";
if ( $blocked ) {
  [$s, $j] = call('/api/chat_rooms.php', login_as((int) $blocked['user_id']));
  check('rooms: 401 blocked, no data', $s === 401 && ($j['error'] ?? '') === 'blocked', "status $s");
} else {
  echo "  (no blocked user in this database)\n";
}

// --- Wrong method, bad input ----------------------------------------------------
echo "\nRequests\n";
$player_cookie = $alive ? login_as((int) $alive['user_id']) : null;
[$s] = call('/api/chat_rooms.php', $player_cookie, 'POST');
check('rooms: POST is 405', $s === 405, "status $s");
[$s] = call('/api/chat_messages.php?room_id=abc', $player_cookie);
check('messages: room_id=abc is 400', $s === 400, "status $s");
[$s] = call('/api/chat_messages.php', $player_cookie);
check('messages: no room_id is 400', $s === 400, "status $s");
[$s] = call('/api/chat_messages.php?room_id=99999999', $player_cookie);
check('messages: a room that does not exist is 403', $s === 403, "status $s");

// --- Not in the game ---------------------------------------------------------------
foreach ( ['Logged in, not in the game' => $outsider, 'Admin, not in the game' => $admin] as $who => $user ) {
  echo "\n$who\n";
  if ( ! $user ) {
    echo "  (none found)\n";
    continue;
  }
  $cookie = login_as((int) $user['user_id']);
  [$s, $rooms, $raw] = call('/api/chat_rooms.php', $cookie);
  check("$who: rooms answer 200", $s === 200 && is_array($rooms), "status $s");
  $seen = array_intersect(array_map(fn($r) => (int) $r['id'], $rooms ?: []), $game_rooms);
  check("$who: none of game $gid's rooms", $seen === []);
  [$s, $j] = call("/api/chat_messages.php?room_id={$game_rooms[0]}", $cookie);
  check("$who: reading game $gid's room is 403", $s === 403 && ($j['error'] ?? '') === 'forbidden', "status $s");
}

// --- Players ----------------------------------------------------------------------
foreach ( ['Player (alive)' => $alive, 'Dead player' => $dead, 'Replaced player' => $replaced] as $who => $user ) {
  echo "\n$who\n";
  if ( ! $user ) {
    echo "  (none found)\n";
    continue;
  }
  $uid = (int) $user['user_id'];
  $cookie = login_as($uid);
  [$s, $rooms, $raw] = call('/api/chat_rooms.php', $cookie);
  if ( ! check("$who: rooms answer 200", $s === 200 && is_array($rooms), "status $s: " . substr($raw, 0, 200)) ) {
    continue;
  }
  $member = member_rooms($uid);
  check_rooms($who, $uid, $rooms, array_keys($member));
  leak_check("$who rooms", $raw, array_keys($member));
  foreach ( array_slice($member, 0, 4, true) as $room_id => $w ) {
    check_messages($who, $uid, $cookie, $room_id, $w);
  }
}

// --- Moderator ----------------------------------------------------------------------
echo "\nModerator\n";
if ( $mod ) {
  $uid = (int) $mod['user_id'];
  $cookie = login_as($uid);
  [$s, $rooms, $raw] = call('/api/chat_rooms.php', $cookie);
  if ( check('Moderator: rooms answer 200', $s === 200 && is_array($rooms), "status $s") ) {
    check_rooms('Moderator', $uid, $rooms, array_merge(array_keys(member_rooms($uid)), $game_rooms));
    leak_check('Moderator rooms', $raw, $game_rooms);
    $member = member_rooms($uid);
    foreach ( array_slice($game_rooms, 0, 4) as $room_id ) {
      check_messages('Moderator', $uid, $cookie, $room_id, $member[$room_id] ?? null);
    }
  }
} else {
  echo "  (no moderator found)\n";
}

// --- Finished game ------------------------------------------------------------------
echo "\nFinished game\n";
if ( $finished_room && $outsider ) {
  $uid = (int) $outsider['user_id'];
  $cookie = login_as($uid);
  check_messages('Anyone logged in, Finished game', $uid, $cookie, (int) $finished_room['id'], null);
  [$s, $rooms] = call('/api/chat_rooms.php', $cookie);
  $finished_listed = array_filter($rooms ?: [], fn($r) => (int) $r['id'] === (int) $finished_room['id']);
  check('Finished game: not in the room list (In Progress games only)', $finished_listed === []);
} else {
  echo "  (no finished room found)\n";
}

printf("\n%d passed, %d failed\n", $pass, $fail);
exit($fail ? 1 : 0);
