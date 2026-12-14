<?php
// test_api_game_actions.php: the mobile app's game orders (werewolf/api/game_actions.php)
// and the main site's order form (game_action.php), run against the real data in
// the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_api_game_actions.php
//
// It borrows three living players' seats (players with no orders of their own
// there, so only the test's orders count) in a game In Progress, sets their order
// settings for the test, and puts every setting back when it finishes. It makes
// temporary rooms named "API TEST step6 ..." and deletes them (with their
// messages and members), and deletes the Game_orders rows it made.
//
// The key checks: the server refuses anything the order form wouldn't offer, and
// the same orders sent through the page and the API are stored the same.

include_once __DIR__ . '/api_test_lib.php';

const PREFIX = 'API TEST step6';
const SEAT_COLUMNS = ['game_action', 'ga_desc', 'ga_text', 'ga_group', 'ga_lock', 'death_phase', 'death_day'];

echo "Game actions API ($base)\n";

// --- Real users and game ---------------------------------------------------------------
$living = "select pa.user_id, pa.original_id from Players_all pa
             join Players p on p.game_id = pa.game_id and p.user_id = pa.original_id
            where pa.game_id = ? and pa.type in ('player', 'replacement')
              and coalesce(p.death_phase, '') in ('', 'Alive') and p.death_day is null
              and pa.user_id not in (select user_id from Moderators where game_id = pa.game_id)
              and not exists(select 1 from Game_orders o where o.game_id = pa.game_id and o.user_id = pa.user_id)
            order by pa.user_id";
$game = null;
foreach ( rows("select g.id, g.title, g.day, g.phase from Games g where g.status = 'In Progress' and g.phase = 'day'
                 and exists(select 1 from Moderators m where m.game_id = g.id and m.user_id <> 306) order by g.id desc") as $g ) {
  if ( count(rows($living, [(int) $g['id']])) >= 3 ) {
    $game = $g;
    break;
  }
}
if ( ! $game ) {
  exit("No game In Progress, by day, with a moderator and three living players without orders.\n");
}
$gid = (int) $game['id'];
$day = (int) $game['day'];
[$a, $b, $c] = array_slice(rows($living, [$gid]), 0, 3);
$A = (int) $a['user_id'];
$B = (int) $b['user_id'];
$C = (int) $c['user_id'];
$name = fn(int $id) => one('select name from Users where id = ?', [$id])['name'];
$mod = (int) one('select user_id from Moderators where game_id = ? and user_id <> 306 limit 1', [$gid])['user_id'];
$outsider = (int) one("select id from Users u where u.level = '3'
                        and u.id not in (select user_id from Players_all where game_id = ?)
                        and u.id not in (select user_id from Moderators where game_id = ?) limit 1", [$gid, $gid])['id'];
$finished = one("select pa.game_id, pa.user_id from Players_all pa join Games g on g.id = pa.game_id
                  where g.status = 'Finished' and pa.type in ('player', 'replacement') order by g.id desc limit 1");
echo "Game $gid ({$game['title']}), day $day: players $A, $B, $C; moderator $mod; outsider $outsider\n";

// Everything this test changes is put back by cleanup(), even after a failure.
$saved = [];
foreach ( [$a, $b, $c] as $seat ) {
  $saved[(int) $seat['original_id']] = one('select ' . implode(', ', SEAT_COLUMNS) . ' from Players where user_id = ? and game_id = ?',
    [(int) $seat['original_id'], $gid]);
}
$first_order = (int) one('select coalesce(max(id), 0) + 1 as n from Game_orders')['n'];

function cleanup(): void {
  global $saved, $gid, $first_order;
  foreach ( $saved as $seat_id => $row ) {
    $set = implode(', ', array_map(fn($c) => "`$c` = ?", SEAT_COLUMNS));
    db_query("update Players set $set where user_id = ? and game_id = ?", [...array_values($row), $seat_id, $gid]);
  }
  db_query('delete from Game_orders where id >= ? and game_id = ?', [$first_order, $gid]);
  foreach ( array_column(rows('select id from Chat_rooms where name like ?', [PREFIX . '%']), 'id') as $id ) {
    db_query('delete from Chat_messages where room_id = ?', [$id]);
    db_query('delete from Chat_users where room_id = ?', [$id]);
    db_query('delete from Chat_rooms where id = ?', [$id]);
  }
}
foreach ( array_column(rows('select id from Chat_rooms where name like ?', [PREFIX . '%']), 'id') as $id ) {
  db_query('delete from Chat_messages where room_id = ?', [$id]);
  db_query('delete from Chat_users where room_id = ?', [$id]);
  db_query('delete from Chat_rooms where id = ?', [$id]);
}
register_shutdown_function('cleanup');

/** Set a borrowed seat's order settings. */
function seat(array $player, array $set): void {
  global $gid;
  $cols = implode(', ', array_map(fn($c) => "`$c` = ?", array_keys($set)));
  db_query("update Players set $cols where user_id = ? and game_id = ?", [...array_values($set), (int) $player['original_id'], $gid]);
}

function make_room(int $game_id, string $tag, array $members, string $lock = 'Off'): int {
  db_query("insert into Chat_rooms (game_id, name, `lock`, created) values (?, ?, ?, now())", [$game_id, PREFIX . " $tag", $lock]);
  $room_id = (int) mysql_insert_id();
  foreach ( $members as $uid => $user_lock ) {
    db_query("insert into Chat_users (room_id, user_id, last_view, color, `lock`, open) values (?, ?, now(), '#336699', ?, now() - interval 2 hour)",
      [$room_id, $uid, $user_lock]);
  }
  return $room_id;
}

function orders_made(): array {
  global $first_order, $gid;
  return rows('select id, user_id, `desc`, target_id, user_text, cancel, day from Game_orders where id >= ? and game_id = ? order by id',
    [$first_order, $gid]);
}

function latest_order(): ?array {
  $all = orders_made();
  return $all ? end($all) : null;
}

function latest_message(int $room_id): ?array {
  return one('select id, user_id, message from Chat_messages where room_id = ? order by id desc limit 1', [$room_id]);
}

function api(?string $cookie, string $method, array $body = []): array {
  global $gid;
  if ( $method === 'GET' ) {
    return call("/api/game_actions.php?game_id=$gid", $cookie);
  }
  return call('/api/game_actions.php', $cookie, $method, ['game_id' => $gid] + $body);
}

/** Send the order form, as the chat page does (a form post to game_action.php). */
function page(string $cookie, array $fields, ?array $headers = null): array {
  global $gid;
  return call('/game_action.php', $cookie, 'POST', http_build_query(['game_id' => $gid] + $fields), $headers,
    'application/x-www-form-urlencoded');
}

function refused(array $answer, string $reason): bool {
  return $answer[0] === 403 && ($answer[1]['reason'] ?? '') === $reason;
}

// Seats for the test: A and B share a group; C has no actions.
seat($a, ['game_action' => 'alive', 'ga_desc' => "Kill, Protect,Ponder life's mysteries,", 'ga_text' => 'on',
          'ga_group' => PREFIX, 'ga_lock' => null, 'death_phase' => '', 'death_day' => null]);
seat($b, ['game_action' => 'all', 'ga_desc' => 'Kill', 'ga_text' => '', 'ga_group' => PREFIX, 'ga_lock' => null,
          'death_phase' => '', 'death_day' => null]);
seat($c, ['game_action' => 'none', 'ga_desc' => '', 'ga_text' => '', 'ga_group' => null, 'ga_lock' => null,
          'death_phase' => '', 'death_day' => null]);

$mod_room = make_room($gid, 'Mod chat - test', [$A => 'Off', $B => 'Off', $mod => 'Off']);
$team_room = make_room($gid, 'team', [$A => 'Off', $B => 'Off']);
$locked_room = make_room($gid, 'locked', [$A => 'Off'], 'On');
$other_room = make_room($gid, 'not yours', [$B => 'Off']);

$pa = login_as($A);
$pb = login_as($B);
$pc = login_as($C);
$m = login_as($mod);
$o = login_as($outsider);

// --- Who and how ---------------------------------------------------------------------------
echo "\nRequests\n";
[$s, $j] = api(null, 'GET');
check('logged out: 401', $s === 401 && ($j['error'] ?? '') === 'logged_out', "status $s");
[$s] = call('/api/game_actions.php', $pa, 'POST', ['game_id' => $gid, 'desc' => 'Kill', 'target_id' => $B], []);
check('POST without X-Cassy-Request: 403', $s === 403, "status $s");
[$s] = call('/api/game_actions.php', $pa, 'PUT', ['game_id' => $gid, 'locked' => true], ['X-Cassy-Request: 1', 'Sec-Fetch-Site: cross-site']);
check('PUT labelled cross-site: 403', $s === 403, "status $s");
[$s] = call('/api/game_actions.php', $pa, 'DELETE', ['game_id' => $gid]);
check('DELETE: 405', $s === 405, "status $s");
[$s] = call('/api/game_actions.php', $pa);
check('no game_id: 400', $s === 400, "status $s");
[$s] = call('/api/game_actions.php', $pa, 'POST', 'not json');
check('a body that is not JSON: 400', $s === 400, "status $s");
foreach ( ['desc missing' => ['target_id' => $B], 'target not a number' => ['desc' => 'Kill', 'target_id' => "$B"],
           'room_ids not a list' => ['desc' => 'Kill', 'target_id' => $B, 'room_ids' => $mod_room],
           'cancel not true/false' => ['desc' => 'Kill', 'cancel' => 'yes']] as $what => $body ) {
  [$s] = api($pa, 'POST', $body);
  check("$what: 400", $s === 400, "status $s");
}
[$s] = api($pa, 'PUT', ['locked' => 'yes']);
check('PUT locked not true/false: 400', $s === 400, "status $s");
foreach ( ['the moderator' => $m, 'someone not in the game' => $o] as $who => $cookie ) {
  [$s] = api($cookie, 'GET');
  check("GET by $who: 403", $s === 403, "status $s");
  [$s] = api($cookie, 'POST', ['desc' => 'Kill', 'target_id' => $B]);
  check("POST by $who: 403", $s === 403, "status $s");
}
[$s] = call('/api/game_actions.php?game_id=99999999', $pa);
check('a game that does not exist: 403', $s === 403, "status $s");
if ( $finished ) {
  [$s] = call("/api/game_actions.php?game_id={$finished['game_id']}", login_as((int) $finished['user_id']));
  check('a player in a Finished game: 403', $s === 403, "status $s");
}
check('none of these stored an order', orders_made() === []);

// --- What you may do ----------------------------------------------------------------------
echo "\nWhat the form offers\n";
[$s, $j, $raw] = api($pa, 'GET');
check('GET: 200', $s === 200, "status $s $raw");
check('actions: ga_desc split on commas, blank parts dropped',
  ($j['actions'] ?? null) === ['Kill', ' Protect', "Ponder life's mysteries"], json_encode($j['actions'] ?? null));
check('day, phase, text box, group, not locked, alive',
  ($j['day'] ?? 0) === $day && ($j['phase'] ?? '') === 'day' && ($j['text'] ?? false) === true
  && ($j['group'] ?? '') === PREFIX && ($j['locked'] ?? true) === false && ($j['alive'] ?? false) === true);
$living_ids = array_map('intval', array_column(rows("select user_id from Players_r where game_id = ?
  and (death_phase = '' or death_phase is null or death_phase = 'Alive')", [$gid]), 'user_id'));
$target_ids = array_column($j['targets'] ?? [], 'id');
sort($living_ids);
$sorted = $target_ids;
sort($sorted);
check('alive-target action: living players only', $sorted === $living_ids, json_encode($target_ids));
check('you are marked in the target list', count(array_filter($j['targets'] ?? [], fn($t) => $t['me'] && $t['id'] === $A)) === 1);
$room_list = array_column($j['rooms'] ?? [], 'default', 'id');
check('rooms: yours that are unlocked, "Mod chat -" ticked',
  ($room_list[$mod_room] ?? null) === true && ($room_list[$team_room] ?? null) === false
  && ! isset($room_list[$locked_room]) && ! isset($room_list[$other_room]), json_encode($room_list));
check('no user ids except target ids', array_intersect(all_keys($j), ['user_id', 'uid', 'original_id', 'seat_id']) === []);

seat($b, ['game_action' => 'dead']);
seat($c, ['death_phase' => 'Day', 'death_day' => $day]);
[, $jb] = api($pb, 'GET');
$first = $jb['targets'][0] ?? [];
check("dead-target action by day: \"Today's Daykill Victim\" first, then dead players",
  ($first['id'] ?? -1) === 0 && ($first['status'] ?? '') === 'Daykill'
  && in_array($C, array_column($jb['targets'], 'id'), true)
  && ! in_array($A, array_column($jb['targets'], 'id'), true), json_encode($jb['targets'] ?? null));
[, $jc] = api($pc, 'GET');
check('a dead player: alive false, no actions', ($jc['alive'] ?? true) === false && ($jc['actions'] ?? null) === []);
seat($b, ['game_action' => 'all']);
seat($c, ['death_phase' => '', 'death_day' => null]);

// --- Refused: anything the form wouldn't offer ---------------------------------------------
echo "\nRefusals (API)\n";
$refusals = [
  'an action that is not yours' => [$pa, ['desc' => 'Vanish', 'target_id' => $B], 'bad_action'],
  'an action with its leading space missing' => [$pa, ['desc' => 'Protect', 'target_id' => $B], 'bad_action'],
  'a target outside the game' => [$pa, ['desc' => 'Kill', 'target_id' => $outsider], 'bad_target'],
  "\"Today's Daykill Victim\" for an alive-target action" => [$pa, ['desc' => 'Kill', 'target_id' => 0], 'bad_target'],
  'no target when the form lists some' => [$pa, ['desc' => 'Kill'], 'target_required'],
  'a note when the action takes none' => [$pb, ['desc' => 'Kill', 'target_id' => $A, 'text' => 'hi'], 'bad_text'],
  'a note over 255 characters' => [$pa, ['desc' => 'Kill', 'target_id' => $B, 'text' => str_repeat('x', 256)], 'text_too_long'],
  'a room you are not in' => [$pa, ['desc' => 'Kill', 'target_id' => $B, 'room_ids' => [$other_room]], 'bad_room'],
  'a locked room' => [$pa, ['desc' => 'Kill', 'target_id' => $B, 'room_ids' => [$locked_room]], 'bad_room'],
  'a player with no actions' => [$pc, ['desc' => 'Kill', 'target_id' => $B], 'bad_action'],
];
foreach ( $refusals as $what => [$cookie, $body, $reason] ) {
  $answer = api($cookie, 'POST', $body);
  check("$what: 403 $reason", refused($answer, $reason), "status {$answer[0]} {$answer[2]}");
}
seat($c, ['ga_desc' => 'Kill', 'game_action' => 'alive', 'death_phase' => 'Day', 'death_day' => $day]);
check('a dead player: 403 dead', refused(api($pc, 'POST', ['desc' => 'Kill', 'target_id' => $B]), 'dead'));
check('a dead player locking: 403 dead', refused(api($pc, 'PUT', ['locked' => true]), 'dead'));
seat($c, ['ga_desc' => '', 'game_action' => 'none', 'death_phase' => '', 'death_day' => null]);
check('none of these stored an order', orders_made() === []);

echo "\nRefusals (order form)\n";
page($pa, ['desc' => 'Vanish', 'target_id' => $B, 'submit' => 'Submit']);
check('form: an action that is not yours is not stored', orders_made() === []);
page($pa, ['desc' => 'Kill', 'target_id' => $outsider, 'submit' => 'Submit']);
check('form: a target outside the game is not stored', orders_made() === []);
page($pa, ['desc' => 'Kill', 'target_id' => $B, 'room_' . $other_room => 'on', 'submit' => 'Submit']);
$order = latest_order();
check('form: a room you are not in is ignored, as before (the order is kept)',
  $order !== null && latest_message($other_room) === null);
db_query('delete from Game_orders where id >= ? and game_id = ?', [$first_order, $gid]);

// --- Sending orders -----------------------------------------------------------------------
echo "\nSubmit and cancel\n";
[$s, $j, $raw] = api($pa, 'POST', ['desc' => 'Kill', 'target_id' => $B, 'text' => 'at <b onmouseover="x()">dawn</b>',
                                    'room_ids' => [$mod_room]]);
check('submit: 200', $s === 200, "status $s $raw");
$order = latest_order();
check('stored: you, the action, target, cleaned note, today', $order !== null && (int) $order['user_id'] === $A
  && $order['desc'] === 'Kill' && (int) $order['target_id'] === $B && $order['user_text'] === 'at <b>dawn</b>'
  && $order['cancel'] === null && (int) $order['day'] === $day, json_encode($order));
$msg = latest_message($mod_room);
$expected = '<b>Kill ' . $name($B) . ' at <b>dawn</b></b>';
check('posted to the ticked room only', $msg !== null && $msg['message'] === $expected && (int) $msg['user_id'] === $A
  && latest_message($team_room) === null, json_encode($msg));
check('answer: the post, as the message list sends it',
  count($j['posted'] ?? []) === 1 && ($j['posted'][0]['message'] ?? '') === $expected && ($j['posted'][0]['from'] ?? '') === 'me');
check('answer: the order counts today, status submitted',
  ($j['actions']['current'][0]['desc'] ?? '') === 'Kill' && ($j['actions']['current'][0]['target'] ?? '') === $name($B)
  && ($j['status'] ?? null) === ['has_actions' => true, 'submitted' => true, 'locked' => false,
                                  'action_count' => 3, 'order_count' => 1], json_encode($j['status'] ?? null));
check('answer: times are UTC', str_ends_with($j['actions']['current'][0]['at'] ?? '', 'Z'));

[, $jb] = api($pb, 'GET');
check("a group member sees the group's order", ($jb['actions'] ?? null) === ['Kill']
  && ($jb['current'][0]['player'] ?? '') === $name($A) && ($jb['current'][0]['target'] ?? '') === $name($B));
[, $jc] = api($pc, 'GET');
check('someone outside the group does not', ($jc['current'] ?? null) === [] && ($jc['history'] ?? null) === []);

[$s, $j] = api($pb, 'POST', ['desc' => 'Kill', 'target_id' => $C]);
check("group: the latest order from anyone in the group counts",
  $s === 200 && count($j['actions']['current']) === 1 && $j['actions']['current'][0]['player'] === $name($B)
  && $j['actions']['current'][0]['target'] === $name($C), json_encode($j['actions']['current'] ?? null));

[$s, $j] = api($pa, 'POST', ['desc' => 'Kill', 'cancel' => true, 'room_ids' => [$mod_room, $team_room]]);
$order = latest_order();
check("cancel: 200, stored as cancel 2 with the cancelled order's target", $s === 200 && (int) $order['cancel'] === 2
  && (int) $order['target_id'] === $C && $order['user_text'] === '' && $order['desc'] === 'Kill', json_encode($order));
check('cancel: the history shows which order was cancelled',
  ($j['actions']['history'][0]['orders'][0]['target'] ?? '') === $name($C) && ! isset($j['actions']['history'][0]['orders'][0]['target_id']));
$expected = '<b>Canceled Kill ' . $name($C) . '</b>';
check("cancel: the order it cancels (the group's latest) posted to both rooms, \"Canceled\" first",
  latest_message($mod_room)['message'] === $expected && latest_message($team_room)['message'] === $expected,
  latest_message($mod_room)['message']);
check('cancel: no order counts now', ($j['actions']['current'] ?? null) === [] && $j['status']['submitted'] === false);
check('history: newest first, cancel marked', ($j['actions']['history'][0]['day'] ?? 0) === $day
  && count($j['actions']['history'][0]['orders']) === 3 && $j['actions']['history'][0]['orders'][0]['cancelled'] === true);

check('cancel with nothing to cancel: 403 nothing_to_cancel',
  refused(api($pa, 'POST', ['desc' => 'Kill', 'cancel' => true]), 'nothing_to_cancel'));

// The order form: a "Cancel ..." choice in the action list for each order that counts.
$thread = one('select thread_id from Games where id = ?', [$gid])['thread_id'];
$tab = fn() => call("/game_chat.php?thread_id=$thread&tab=2", $pa)[2];
check('form: no Cancel choice and no Cancel button when nothing counts',
  ! str_contains($tab(), "value='cancel:") && ! str_contains($tab(), 'Cancel Previous Order'));
page($pa, ['desc' => 'Kill', 'target_id' => $C, 'user_text' => 'new avatar', 'room_' . $mod_room => 'on', 'submit' => 'Submit']);
check('form: a Cancel choice for the order', str_contains($tab(), "<option value='cancel:Kill'>Cancel Kill " . $name($C) . "</option>"));
// The form still sends its other fields as they stand (the first target, an empty note): ignored.
page($pa, ['desc' => 'cancel:Kill', 'target_id' => $B, 'user_text' => '', 'room_' . $mod_room => 'on', 'submit' => 'Submit']);
check('form cancel: posts the cancelled order, not the form\'s fields',
  latest_message($mod_room)['message'] === '<b>Canceled Kill ' . $name($C) . ' new avatar</b>', latest_message($mod_room)['message']);
check('form cancel: the Cancel choice is gone', ! str_contains($tab(), "value='cancel:"));
check('order log: "Canceled: <target> <note>" for the cancel', str_contains($tab(), '<td>Canceled: ' . $name($C) . ' new avatar</td>'));
db_query("insert into Game_orders (user_id, game_id, `desc`, target_id, user_text, cancel, day) values (?, ?, 'Kill', ?, '', 1, ?)",
  [$A, $gid, $B, $day]);
check('order log: an old-style cancel still shows just "canceled"', str_contains($tab(), '<td>canceled</td>'));
[, $j] = api($pa, 'GET');
check("history: an old-style cancel shows no target", ($j['history'][0]['orders'][0]['target'] ?? 'x') === ''
  && $j['history'][0]['orders'][0]['cancelled'] === true);

[$s, $j] = api($pa, 'POST', ['desc' => ' Protect', 'target_id' => $A]);
check('an action with a leading space, as the form sends it: 200', $s === 200 && latest_order()['desc'] === ' Protect');

// --- Locking -------------------------------------------------------------------------------
echo "\nLock and unlock\n";
[$s, $j] = api($pa, 'PUT', ['locked' => true]);
$lock = fn() => one('select ga_lock from Players where user_id = ? and game_id = ?', [(int) $a['original_id'], $gid])['ga_lock'];
check('lock: 200, ga_lock set on your seat', $s === 200 && $j['actions']['locked'] === true && $j['status']['locked'] === true
  && $lock() !== null);
check('locked: orders refused', refused(api($pa, 'POST', ['desc' => 'Kill', 'target_id' => $B]), 'locked'));
$count = count(orders_made());
page($pa, ['desc' => 'Kill', 'target_id' => $B, 'submit' => 'Submit']);
check('locked: the form is refused too', count(orders_made()) === $count);
[$s, $j] = api($pa, 'PUT', ['locked' => false]);
check('unlock: 200, ga_lock cleared', $s === 200 && $j['actions']['locked'] === false && $lock() === null);

call("/game_action.php?game_id=$gid&action=lock", $pa);
check('form: the old lock link no longer locks', $lock() === null);
page($pa, ['action' => 'lock'], []);
check('form: a lock POST without the CSRF token is refused', $lock() === null);
page($pa, ['action' => 'lock']);
check('form: a lock POST from the page locks', $lock() !== null);
page($pa, ['action' => 'unlock']);
check('form: unlock POST unlocks', $lock() === null);

// --- The page and the API store the same ---------------------------------------------------
echo "\nSame as the order form\n";
$cases = [
  'target and note' => ['desc' => 'Kill', 'target_id' => $C, 'text' => 'quietly & <i>now</i>'],
  'apostrophe in the action' => ['desc' => "Ponder life's mysteries", 'target_id' => $B, 'text' => ''],
  'script in the note' => ['desc' => 'Kill', 'target_id' => $C, 'text' => '<script>alert(1)</script>hi'],
];
foreach ( $cases as $what => $case ) {
  page($pa, ['desc' => $case['desc'], 'target_id' => $case['target_id'], 'user_text' => $case['text'],
             'room_' . $mod_room => 'on', 'submit' => 'Submit']);
  $from_page = latest_order();
  $page_msg = latest_message($mod_room);
  api($pa, 'POST', $case + ['room_ids' => [$mod_room]]);
  $from_api = latest_order();
  $api_msg = latest_message($mod_room);
  $strip = fn($o) => array_diff_key($o, ['id' => 1]);
  check("$what: same order", $from_page !== null && $from_page['id'] !== $from_api['id'] && $strip($from_page) === $strip($from_api),
    json_encode([$from_page, $from_api]));
  check("$what: same post", $page_msg['id'] !== $api_msg['id'] && $page_msg['message'] === $api_msg['message'],
    json_encode([$page_msg['message'], $api_msg['message']]));
}
check('nothing stored a script', ! array_filter(orders_made(), fn($o) => stripos($o['user_text'], '<script') !== false));

// --- The game card -------------------------------------------------------------------------
echo "\nGame card\n";
[$s, $games] = call('/api/games.php', $pa);
$card = array_values(array_filter($games ?? [], fn($g) => $g['id'] === $gid))[0] ?? null;
[, $j] = api($pa, 'GET');
check('games.php: action_status as game_actions reports it', $card !== null
  && $card['action_status'] === ['has_actions' => true, 'submitted' => count($j['current']) > 0, 'locked' => false,
                                 'action_count' => 3, 'order_count' => count($j['current'])],
  json_encode($card['action_status'] ?? null));

// --- Orders in: none, some or all ----------------------------------------------------------
echo "\nOrder counts\n";
// C (no group, no orders) gets two actions; Protect keeps the form's leading space.
seat($c, ['game_action' => 'alive', 'ga_desc' => 'Kill, Protect']);
$counts = function (string $cookie): ?array {
  global $gid;
  [, $games] = call('/api/games.php', $cookie);
  $card = array_values(array_filter($games ?? [], fn($g) => $g['id'] === $gid))[0] ?? null;
  return $card === null ? null : array_intersect_key($card['action_status'] ?? [], ['action_count' => 1, 'order_count' => 1, 'submitted' => 1]);
};
check('none in: 0 of 2', $counts($pc) === ['submitted' => false, 'action_count' => 2, 'order_count' => 0], json_encode($counts($pc)));
[$s, $j] = api($pc, 'POST', ['desc' => 'Kill', 'target_id' => $A]);
check('some in: 1 of 2', $s === 200 && $j['status']['action_count'] === 2 && $j['status']['order_count'] === 1
  && $j['status']['submitted'] === true, json_encode($j['status'] ?? null));
[$s, $j] = api($pc, 'POST', ['desc' => ' Protect', 'target_id' => $B]);
check('all in: 2 of 2', $s === 200 && $j['status']['action_count'] === 2 && $j['status']['order_count'] === 2,
  json_encode($j['status'] ?? null));
[$s] = api($pc, 'POST', ['desc' => 'Kill', 'target_id' => $B]);
check('a replaced order still counts once', $s === 200
  && $counts($pc) === ['submitted' => true, 'action_count' => 2, 'order_count' => 2], json_encode($counts($pc)));
[$s, $j] = api($pc, 'POST', ['desc' => ' Protect', 'cancel' => true]);
check('a cancel takes it back to 1 of 2', $s === 200 && $j['status']['order_count'] === 1, json_encode($j['status'] ?? null));
seat($c, ['ga_desc' => 'Protect']);
check("an order for an action you no longer have isn't counted",
  $counts($pc) === ['submitted' => true, 'action_count' => 1, 'order_count' => 0], json_encode($counts($pc)));
seat($c, ['game_action' => 'none', 'ga_desc' => '']);

finish();
