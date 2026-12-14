<?php
// /api/game_actions.php: your game orders (game actions) in one game.
//
//   GET  ?game_id=N                        what you may do now, today's orders and your history
//   POST {game_id, desc, target_id?, text?, room_ids?, cancel?}   submit or cancel an order
//   PUT  {game_id, locked}                 lock or unlock your orders for the day
//
// The rules are the order form's (php/game_orders.php, shared with game_action.php):
// only someone holding a seat in a game In Progress, as game_action.php checks
// with is_current_player(). Moderators use the full site. target_id 0 is "Today's
// Daykill Victim"; omit it (or send null) for no target. A cancel names only the
// action (desc): it cancels the order for that action that counts today, and the
// post repeats that order's target and note.
//
// Refusals answer 403 with a reason, as chat_send.php does:
//   {"error": "forbidden", "reason": "<ORDER_REFUSALS key>", "message": "..."}
// Every answer to POST and PUT carries the new state ({actions, status}); a POST
// also returns the chat posts it made ({posted}), as the message list sends them.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

$me = api_start(['GET', 'POST', 'PUT']);
$uid = (int) $me['id'];
// safe_html(). Loaded after api_start(): common.php connects to the database as it
// loads, and api_start() is what turns failures into JSON answers.
include_once __DIR__ . '/../php/common.php';
include_once __DIR__ . '/../php/game_orders.php';

$method = $_SERVER['REQUEST_METHOD'];
$body = $method === 'GET' ? [] : api_body();
$game_id = perm_id($method === 'GET' ? ($_GET['game_id'] ?? null) : ($body['game_id'] ?? null));
if ( $game_id <= 0 ) {
  api_fail(400, 'bad_request', 'Which game? Send game_id.');
}
// The same answer for a game that doesn't exist as for one you aren't playing.
if ( ! is_current_player($game_id) || game_effective_status($game_id) !== 'In Progress' ) {
  api_fail(403, 'forbidden', 'Only a player in this game can send orders while it is in progress.');
}

if ( $method === 'GET' ) {
  api_send(game_actions_state($uid, $game_id));
}

if ( $method === 'PUT' ) {
  if ( ! is_bool($body['locked'] ?? null) ) {
    api_fail(400, 'bad_request', 'Send locked: true or false.');
  }
  game_actions_refuse(game_order_set_lock($uid, $game_id, $body['locked']));
  api_send(game_actions_result($uid, $game_id));
}

// POST: submit or cancel an order.
$desc = $body['desc'] ?? null;
$target_id = $body['target_id'] ?? null;
$text = $body['text'] ?? null;
$room_ids = $body['room_ids'] ?? [];
$cancel = $body['cancel'] ?? false;
if ( ! is_string($desc) || $desc === ''
  || ! ( $target_id === null || ( is_int($target_id) && $target_id >= 0 ) )
  || ! ( $text === null || is_string($text) )
  || ! is_array($room_ids) || ! array_is_list($room_ids)
  || array_filter($room_ids, fn($id) => ! is_int($id) || $id <= 0)
  || ! is_bool($cancel) ) {
  api_fail(400, 'bad_request', 'Send desc, and optionally target_id, text, room_ids and cancel.');
}
$done = game_order_submit($uid, $game_id, $desc, $target_id, $text, $room_ids, $cancel);
game_actions_refuse($done['refusal'] ?? null);

$posted = [];
foreach ( $done['message_ids'] as $room_id => $message_id ) {
  $rows = chat_window_messages($room_id, WHOLE_ROOM, $message_id - 1, $message_id + 1, 1);
  if ( $rows ) {
    $posted[] = chat_api_message($rows[0], $room_id, $uid);
  }
}
api_send(game_actions_result($uid, $game_id) + ['posted' => $posted]);

/** Stop with a 403 when there is a refusal reason. */
function game_actions_refuse(?string $refusal): void {
  if ( $refusal !== null ) {
    api_send(['error' => 'forbidden', 'reason' => $refusal, 'message' => ORDER_REFUSALS[$refusal]], 403);
  }
}

/** The new state after a change: the sheet's data and the game card's chip. */
function game_actions_result(int $uid, int $game_id): array {
  return ['actions' => game_actions_state($uid, $game_id), 'status' => game_order_status($uid, $game_id)];
}

/** What you may do in the game now (GameActions in mobile/src/api/types.ts). */
function game_actions_state(int $uid, int $game_id): array {
  $seat = game_order_seat($uid, $game_id);
  if ( $seat === null ) {
    api_fail(403, 'forbidden', 'Only a player in this game can send orders while it is in progress.');
  }
  $title = mysqli_fetch_row(db_query('select title from Games where id = ?', [$game_id]))[0] ?? '';
  // Orders as the app sees them: API times, and no target ids.
  $orders = fn(array $list) => array_map(fn($o) => array_diff_key(['at' => chat_api_time($o['at'])] + $o, ['target_id' => 1]), $list);
  return [
    'game_id' => $game_id,
    'game_title' => (string) $title,
    'day' => $seat['day'],
    'phase' => $seat['phase'],
    'actions' => $seat['actions'],
    'target_type' => $seat['target_type'],
    'text' => $seat['text'],
    'group' => $seat['group'],
    'locked' => $seat['locked'],
    // Dead players see their history but can't send orders or lock.
    'alive' => $seat['alive'],
    'targets' => array_map(fn($t) => $t + ['me' => $t['id'] === $uid], game_order_targets($game_id, $seat)),
    'rooms' => game_order_rooms($uid, $game_id),
    'current' => $orders(game_order_current($uid, $game_id, $seat)),
    'history' => array_map(fn($d) => ['day' => $d['day'], 'orders' => $orders($d['orders'])],
      game_order_history($uid, $game_id, $seat)),
  ];
}
