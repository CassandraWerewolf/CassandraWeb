<?php
// GET /api/chat_messages.php?room_id=N[&before=ID]: a room's messages, oldest first.
//
// The newest 100 messages you may read (api/_chat.php: your read window, or the
// whole room for a moderator who isn't a member and for a Finished game). With
// before=ID, the 100 before that message, for scrolling back through the history;
// fewer than 100 means you have reached the start.
//
// Reading doesn't mark the room read (that is a write, step 5). Sends only what
// mobile/src/api/types.ts describes (ChatMessage), with no user ids.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

const PAGE_SIZE = 100;

$me = api_start(['GET']);
$uid = (int) $me['id'];

$room_id = perm_id($_GET['room_id'] ?? null);
if ( $room_id <= 0 ) {
  api_fail(400, 'bad_request', 'Which room? Send room_id.');
}
$before = isset($_GET['before']) ? perm_id($_GET['before']) : null;
if ( $before !== null && $before <= 0 ) {
  api_fail(400, 'bad_request', 'before must be a message id.');
}

// The same answer for a room that doesn't exist as for one you can't read.
$access = chat_room_access($uid, $room_id);
if ( $access === null ) {
  api_fail(403, 'forbidden', "You can't read that room.");
}

$rows = chat_window_messages($room_id, $access['window'], 0, $before, PAGE_SIZE);
api_send(array_map(fn($row) => chat_api_message($row, $room_id, $uid), $rows));
