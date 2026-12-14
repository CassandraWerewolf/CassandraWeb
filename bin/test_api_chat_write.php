<?php
// test_api_chat_write.php: the permission matrix for the mobile app's chat writes
// (werewolf/api/chat_send.php, chat_read.php), run against the real data in the
// dev VM:
//   docker compose exec -T web php /opt/werewolf/test_api_chat_write.php
//
// It makes temporary rooms named "API TEST step5 ..." in real games, with real
// players and a moderator as members, and deletes them (with their messages and
// members) when it starts and when it finishes. Logins: api_test_lib.php.
//
// The key check: the same texts sent through the chat page (get_game_chat.php)
// and through the API are stored the same.

include_once __DIR__ . '/api_test_lib.php';

const PREFIX = 'API TEST step5';

function cleanup(): void {
  $rooms = array_column(rows("select id from Chat_rooms where name like ?", [PREFIX . '%']), 'id');
  foreach ( $rooms as $id ) {
    db_query('delete from Chat_messages where room_id = ?', [$id]);
    db_query('delete from Chat_users where room_id = ?', [$id]);
    db_query('delete from Chat_rooms where id = ?', [$id]);
  }
}
cleanup();
register_shutdown_function('cleanup');

/** A temporary room in $game_id; $members: user id => extra Chat_users columns. */
function make_room(int $game_id, string $tag, array $members, array $room = []): int {
  db_query("insert into Chat_rooms (game_id, name, `lock`, max_post, remaining_post, created) values (?, ?, ?, ?, ?, now())",
    [$game_id, PREFIX . " $tag", $room['lock'] ?? 'Off', $room['max_post'] ?? null, $room['max_post'] ?? null]);
  $room_id = (int) mysql_insert_id();
  foreach ( $members as $uid => $m ) {
    db_query("insert into Chat_users (room_id, user_id, alias, last_view, color, `lock`, max_post, remaining_post, open, close)
              values (?, ?, ?, now() - interval 1 day, '#336699', ?, ?, ?, coalesce(?, now() - interval 2 hour), ?)",
      [$room_id, $uid, $m['alias'] ?? null, $m['lock'] ?? 'Off', $m['max_post'] ?? null, $m['max_post'] ?? null,
       $m['open'] ?? null, $m['close'] ?? null]);
  }
  return $room_id;
}

function message_count(int $room_id): int {
  return (int) one('select count(*) as n from Chat_messages where room_id = ?', [$room_id])['n'];
}

function send(?string $cookie, int $room_id, mixed $text): array {
  return call('/api/chat_send.php', $cookie, 'POST', ['room_id' => $room_id, 'text' => $text]);
}

/** Send through the chat page, as game_chat.js does (a form post to get_game_chat.php). */
function page_send(string $cookie, int $room_id, string $text): void {
  call("/get_game_chat.php?room_id=$room_id&last=0", $cookie, 'POST', 'message=' . rawurlencode($text), null,
    'application/x-www-form-urlencoded');
}

function latest_message(int $room_id): ?array {
  return one('select id, user_id, message from Chat_messages where room_id = ? order by id desc limit 1', [$room_id]);
}

echo "Chat write API ($base)\n";

// --- Real users and games ----------------------------------------------------------
$game = one("select g.id, g.title from Games g where g.status = 'In Progress'
              and exists(select 1 from Moderators m where m.game_id = g.id and m.user_id <> 306)
              and exists(select 1 from Players_all pa join Players p on p.game_id = pa.game_id and p.user_id = pa.original_id
                          where pa.game_id = g.id and pa.type in ('player', 'replacement')
                            and coalesce(p.death_phase, '') in ('', 'Alive')
                            and pa.user_id not in (select user_id from Moderators where game_id = g.id))
            order by g.id desc limit 1");
if ( ! $game ) {
  exit("No game In Progress with a moderator and a living player.\n");
}
$gid = (int) $game['id'];
$player = (int) one("select pa.user_id from Players_all pa join Players p on p.game_id = pa.game_id and p.user_id = pa.original_id
                      where pa.game_id = ? and pa.type in ('player', 'replacement') and coalesce(p.death_phase, '') in ('', 'Alive')
                        and pa.user_id not in (select user_id from Moderators where game_id = ?) limit 1", [$gid, $gid])['user_id'];
$player_name = one('select name from Users where id = ?', [$player])['name'];
$mod = (int) one('select user_id from Moderators where game_id = ? and user_id <> 306 limit 1', [$gid])['user_id'];
$outsider = (int) one("select id from Users u where u.level = '3'
                        and u.id not in (select user_id from Players_all where game_id = ?)
                        and u.id not in (select user_id from Moderators where game_id = ?) limit 1", [$gid, $gid])['id'];
$finished = one("select id from Games where status = 'Finished' order by id desc limit 1");
$signup = one("select g.id, p.user_id from Games g join Players p on p.game_id = g.id
                where g.status = 'Sign-up' and p.user_id not in (select user_id from Moderators where game_id = g.id)
                order by g.id desc limit 1");
echo "Game $gid ({$game['title']}): player $player, moderator $mod; outsider $outsider\n";

// Database times, from the database's clock (it may not be in PHP's time zone).
$closed_at = one('select now() - interval 10 minute as t')['t'];
$room = make_room($gid, 'main', [$player => [], $mod => []]);
$room_locked = make_room($gid, 'room locked', [$player => []], ['lock' => 'On']);
$you_locked = make_room($gid, 'you locked', [$player => ['lock' => 'On']]);
$closed = make_room($gid, 'window closed', [$player => ['close' => $closed_at]]);
$limited = make_room($gid, 'limits', [$player => ['max_post' => 3], $mod => []], ['max_post' => 5]);
$fin_room = $finished ? make_room((int) $finished['id'], 'finished', [$outsider => []]) : null;
$sign_room = $signup ? make_room((int) $signup['id'], 'not started', [(int) $signup['user_id'] => []]) : null;

$p = login_as($player);
$m = login_as($mod);
$o = login_as($outsider);

// --- Who and how ---------------------------------------------------------------------
echo "\nRequests\n";
$before = message_count($room);
[$s, $j] = send(null, $room, 'hello');
check('send logged out: 401', $s === 401 && ($j['error'] ?? '') === 'logged_out', "status $s");
[$s] = call('/api/chat_read.php', null, 'PUT', ['room_id' => $room]);
check('read logged out: 401', $s === 401, "status $s");
[$s] = call('/api/chat_send.php', $p, 'POST', ['room_id' => $room, 'text' => 'hello'], []);
check('send without X-Cassy-Request: 403', $s === 403, "status $s");
[$s] = call('/api/chat_send.php', $p, 'POST', ['room_id' => $room, 'text' => 'hello'], ['X-Cassy-Request: 1', 'Sec-Fetch-Site: cross-site']);
check('send labelled cross-site: 403', $s === 403, "status $s");
[$s] = call('/api/chat_read.php', $p, 'PUT', ['room_id' => $room], []);
check('read without X-Cassy-Request: 403', $s === 403, "status $s");
[$s] = call("/api/chat_send.php?room_id=$room&text=hello", $p);
check('send with GET: 405', $s === 405, "status $s");
[$s] = call('/api/chat_read.php', $p, 'POST', ['room_id' => $room]);
check('read with POST: 405', $s === 405, "status $s");
[$s] = call('/api/chat_send.php', $p, 'POST', 'not json');
check('send with a body that is not JSON: 400', $s === 400, "status $s");
[$s] = call('/api/chat_send.php', $p, 'POST', ['text' => 'hello']);
check('send without room_id: 400', $s === 400, "status $s");
foreach ( ['empty' => '', 'only spaces' => "  \n ", 'not text' => ['x']] as $what => $text ) {
  [$s] = send($p, $room, $text);
  check("send $what: 400", $s === 400, "status $s");
}
[$s] = send($p, $room, str_repeat('a', 70000));
check('send too long to store: 400', $s === 400, "status $s");
check('none of these stored anything', message_count($room) === $before);

// --- Rooms you can't post in -----------------------------------------------------------
echo "\nRefusals\n";
$refusals = [
  ['not in the game', $o, $room, null],
  ['room locked', $p, $room_locked, 'room_locked'],
  ['you locked', $p, $you_locked, 'you_locked'],
  ['window closed', $p, $closed, 'window_closed'],
];
if ( $fin_room ) {
  $refusals[] = ['finished game', $o, $fin_room, 'game_finished'];
}
if ( $sign_room ) {
  $refusals[] = ['game not started', login_as((int) $signup['user_id']), $sign_room, 'game_not_started'];
}
foreach ( $refusals as [$what, $cookie, $room_id, $reason] ) {
  $n = message_count($room_id);
  [$s, $j, $raw] = send($cookie, $room_id, 'hello');
  $ok = $s === 403 && ($j['error'] ?? '') === 'forbidden' && ($j['reason'] ?? null) === $reason;
  check("$what: 403" . ($reason ? " $reason" : ''), $ok, "status $s: $raw");
  check("$what: nothing stored", message_count($room_id) === $n);
}

// --- Same stored result as the chat page -----------------------------------------------
echo "\nSame as the chat page\n";
$texts = [
  'plain' => 'Plain words, nothing special.',
  'formatting' => '**bold** *italic* ***both*** __under__ ~~gone~~',
  'line breaks' => "one\ntwo\r\nthree",
  'faces' => 'look *_* and ~_~ and 2*3*4 and snake_case_name',
  'a link' => 'see https://boardgamegeek.com/thread/1?x=*y* for *more*',
  'script' => 'hi <script>alert(document.cookie)</script> there',
  'attributes' => '<img src=x onerror="alert(1)"> <a href="javascript:alert(1)">x</a> <b onclick="x()">b</b>',
  'HTML tags' => '<b>bold</b> <i>it</i> <font color="red">red</font>',
  'accents and emoji' => "Café ‘quoted’ 🐺 **naïve**",
];
foreach ( $texts as $what => $text ) {
  page_send($p, $room, $text);
  $page = latest_message($room);
  [$s, $j, $raw] = send($p, $room, $text);
  $api = latest_message($room);
  $same = $page && $api && $api['id'] > $page['id'] && $api['message'] === $page['message'] && (int) $api['user_id'] === $player;
  check("$what: stored the same", $same, 'page ' . var_export($page['message'] ?? null, true) . "\n        api  " . var_export($api['message'] ?? null, true));
  $msg = $j['message'] ?? [];
  $answer_ok = $s === 200 && ($msg['id'] ?? 0) === (int) $api['id'] && ($msg['message'] ?? null) === $api['message']
    && ($msg['from'] ?? '') === 'me' && ($msg['author']['name'] ?? '') === $player_name && ($msg['room_id'] ?? 0) === $room
    && preg_match('/Z$/', (string) ($msg['post_time'] ?? ''));
  check("$what: answers the stored message", (bool) $answer_ok, "status $s: " . substr($raw, 0, 200));
  no_ids_check($what, $raw);
}
$stored = implode(' ', array_column(rows('select message from Chat_messages where room_id = ?', [$room]), 'message'));
check('nothing stored has a script, event attribute or javascript: link',
  ! preg_match('/<script|\son[a-z]+\s*=|javascript:/i', $stored));

// --- Post limits -------------------------------------------------------------------------
echo "\nPost limits\n";
$limits = fn() => one('select r.remaining_post as room, cu.remaining_post as you from Chat_rooms r join Chat_users cu on cu.room_id = r.id and cu.user_id = ? where r.id = ?', [$player, $limited]);
[$s, $j] = send($p, $limited, 'counted');
$l = $limits();
check('a player\'s post counts down the room and their own limit', $s === 200 && (int) $l['room'] === 4 && (int) $l['you'] === 2, json_encode($l));
check('the answer gives the room limit', ($j['post_limit'] ?? null) === ['scope' => 'room', 'max' => 5, 'remaining' => 4], json_encode($j['post_limit'] ?? null));
[$s] = send($m, $limited, 'moderator post');
$l = $limits();
check('a moderator\'s post counts nothing', $s === 200 && (int) $l['room'] === 4 && (int) $l['you'] === 2, json_encode($l));
// At 0 the database triggers (Chat_users_bu, Chat_rooms_bu) lock the place or the room.
send($p, $limited, 'second');
send($p, $limited, 'third');
$l = $limits();
check('the player\'s own limit reaches 0 after 3 posts', (int) $l['you'] === 0, json_encode($l));
$n = message_count($limited);
[$s, $j] = send($p, $limited, 'one too many');
check('then their next post is refused: 403 you_locked', $s === 403 && ($j['reason'] ?? null) === 'you_locked' && message_count($limited) === $n,
  "status $s, reason " . ($j['reason'] ?? 'none'));
db_query("update Chat_users set max_post = null, `lock` = 'Off' where room_id = ? and user_id = ?", [$limited, $player]);
db_query('update Chat_rooms set remaining_post = 0 where id = ?', [$limited]);
[$s, $j] = send($p, $limited, 'room at 0');
check('a room at 0 refuses posts: 403 room_locked', $s === 403 && ($j['reason'] ?? null) === 'room_locked', "status $s, reason " . ($j['reason'] ?? 'none'));

// --- Mark read ---------------------------------------------------------------------------
echo "\nMark read\n";
$last_view = fn(int $uid, int $room_id) => one('select last_view, timestampdiff(second, last_view, now()) as ago from Chat_users where user_id = ? and room_id = ?', [$uid, $room_id]);
check('sending marked the room read', (int) $last_view($player, $room)['ago'] <= 5);
db_query('update Chat_users set last_view = now() - interval 1 day where room_id in (?, ?)', [$room, $closed]);
[$s, $j] = call('/api/chat_read.php', $p, 'PUT', ['room_id' => $room]);
check('read: {ok: true}', $s === 200 && $j === ['ok' => true], "status $s");
check('read: last view is now', (int) $last_view($player, $room)['ago'] <= 5);
[$s] = call('/api/chat_read.php', $p, 'PUT', ['room_id' => $closed]);
check('read, window closed: last view is when it closed', $s === 200 && $last_view($player, $closed)['last_view'] === $closed_at,
  $last_view($player, $closed)['last_view'] . " (want $closed_at)");
[$s, $j] = call('/api/chat_read.php', $m, 'PUT', ['room_id' => $room_locked]);
$rows_for_mod = (int) one('select count(*) as n from Chat_users where user_id = ? and room_id = ?', [$mod, $room_locked])['n'];
check('read by a moderator who isn\'t a member: ok, nothing changed', $s === 200 && $j === ['ok' => true] && $rows_for_mod === 0, "status $s");
[$s] = call('/api/chat_read.php', $o, 'PUT', ['room_id' => $room]);
check('read by someone not in the game: 403', $s === 403, "status $s");
[$s] = call('/api/chat_read.php', $p, 'PUT', ['room_id' => 99999999]);
check('read a room that does not exist: 403', $s === 403, "status $s");

finish();
