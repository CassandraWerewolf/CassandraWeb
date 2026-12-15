<?php
// GET /api/chat_updates.php?after=ID: what's new in your chat rooms since message ID.
//
// The app asks every second while a chat room is on screen (as the chat page does
// for its room), every 5 seconds on the room list and every 30 seconds elsewhere.
// One request covers all your rooms: message ids count up across every room.
//
// Rooms: the same ones as chat_rooms.php (chat_listed_rooms), each passing the
// main site's checks (chat_room_access), and only messages inside your read window
// (chat_window_messages), as chat_messages.php sends them.
//
// Answer: {"latest_id": N, "messages": [...], "more": bool}, messages oldest first.
//   - after=0 (the app's first ask): no messages, only latest_id to ask from next.
//   - more: more than UPDATE_LIMIT new messages are waiting (a long time away);
//     none are sent, and the app reloads its rooms instead.
// latest_id is the newest message id in your rooms up to the moment of asking, even
// when the window hides it, so the next ask starts after it. A message posted while
// this runs is left for the next ask: your window ends at "now" (chat_read_window),
// and skipping a message the window hid only because it came a moment later would
// lose it for good.
//
// Reading changes nothing (GET): the app marks a room read with chat_read.php.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

const UPDATE_LIMIT = 200;

$me = api_start(['GET']);
$uid = (int) $me['id'];

$after_raw = $_GET['after'] ?? null;
if ( !is_string($after_raw) || !($after_raw === '0' || perm_id($after_raw) > 0) ) {
  api_fail(400, 'bad_request', 'after must be a message id (0 to start).');
}
$after = (int) $after_raw;

$room_ids = array_map(fn($r) => (int) $r['id'], chat_listed_rooms($uid));
if ( !$room_ids ) {
  api_send(['latest_id' => $after, 'messages' => [], 'more' => false]);
}
$in = implode(',', array_fill(0, count($room_ids), '?'));

if ( $after === 0 ) {
  $result = db_query("select max(id) as top from Chat_messages where room_id in ($in)", $room_ids);
  $top = $result instanceof mysqli_result ? (int) (mysqli_fetch_assoc($result)['top'] ?? 0) : 0;
  api_send(['latest_id' => $top, 'messages' => [], 'more' => false]);
}

// The moment of asking, before anything is read.
$result = db_query("select now() as t");
$asked_at = $result instanceof mysqli_result ? (string) mysqli_fetch_assoc($result)['t'] : '';

// Which rooms have something new, and how much. Usually nothing: this reads only
// the few rows after $after on the primary key.
$result = db_query(
  "select room_id, count(*) as n, max(id) as top from Chat_messages
    where id > ? and post_time <= ? and room_id in ($in) group by room_id",
  [$after, $asked_at, ...$room_ids]
);
$latest = $after;
$total = 0;
$new_rooms = [];
while ( $result instanceof mysqli_result && ($r = mysqli_fetch_assoc($result)) ) {
  $latest = max($latest, (int) $r['top']);
  $total += (int) $r['n'];
  $new_rooms[] = (int) $r['room_id'];
}
if ( $total > UPDATE_LIMIT ) {
  api_send(['latest_id' => $latest, 'messages' => [], 'more' => true]);
}

$messages = [];
foreach ( $new_rooms as $room_id ) {
  $access = chat_room_access($uid, $room_id);
  if ( $access === null ) {
    continue;
  }
  foreach ( chat_window_messages($room_id, $access['window'], $after) as $row ) {
    $messages[] = chat_api_message($row, $room_id, $uid);
    $latest = max($latest, (int) $row['id']); // sent, so never needed again
  }
}
usort($messages, fn($a, $b) => $a['id'] <=> $b['id']);
api_send(['latest_id' => $latest, 'messages' => $messages, 'more' => false]);
