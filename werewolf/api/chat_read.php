<?php
// PUT /api/chat_read.php {"room_id": N}: mark a room read.
//
// chat_mark_read(), as the chat page does each time it shows a room: your last view
// becomes now, or the moment your read window closed. A moderator reading a room
// they aren't a member of has no last view to change, so nothing changes; the
// answer is still {"ok": true}.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

$me = api_start(['PUT']);
$uid = (int) $me['id'];

$room_id = perm_id(api_body()['room_id'] ?? null);
if ( $room_id <= 0 ) {
  api_fail(400, 'bad_request', 'Which room? Send room_id.');
}
// The same answer for a room that doesn't exist as for one you can't read.
if ( chat_room_access($uid, $room_id) === null ) {
  api_fail(403, 'forbidden', "You can't read that room.");
}
chat_mark_read($uid, $room_id);
api_send(['ok' => true]);
