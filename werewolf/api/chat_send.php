<?php
// POST /api/chat_send.php {"room_id": N, "text": "..."}: post a chat message.
//
// The same steps as the chat page (get_game_chat.php): the Discord-style markers
// become HTML (chat_markup), the result is cleaned (safe_html), and
// chat_post_message() checks you may post, stores it and counts down any post
// limits. Then the room is marked read, as the chat page does when it shows your
// message.
//
// Unlike the chat page, which drops a refused message without a word, a refusal
// says why: 403 with "reason" set to a CannotPostReason (mobile/src/api/types.ts).
// Answers SendResult: the stored message and your post limit.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

/** Chat_messages.message is a TEXT column: 65,535 bytes. */
const MAX_STORED_BYTES = 65535;

$me = api_start(['POST']);
$uid = (int) $me['id'];
// safe_html(). Loaded after api_start(): common.php connects to the database as it
// loads, and api_start() is what turns failures into JSON answers.
include_once __DIR__ . '/../php/common.php';

$body = api_body();
$room_id = perm_id($body['room_id'] ?? null);
$text = $body['text'] ?? null;
if ( $room_id <= 0 ) {
  api_fail(400, 'bad_request', 'Which room? Send room_id.');
}
if ( ! is_string($text) || trim($text) === '' ) {
  api_fail(400, 'bad_request', 'There is no message to send.');
}

// The same answer for a room that doesn't exist as for one you can't read.
if ( chat_room_access($uid, $room_id) === null ) {
  api_fail(403, 'forbidden', "You can't read that room.");
}
$refusal = chat_post_refusal($uid, $room_id);
if ( $refusal !== null ) {
  api_send(['error' => 'forbidden', 'reason' => $refusal, 'message' => "You can't post in this room."], 403);
}

$html = safe_html(chat_markup($text), '<a>');
if ( strlen($html) > MAX_STORED_BYTES ) {
  api_fail(400, 'bad_request', 'That message is too long to send.');
}

$message_id = chat_post_message($uid, $room_id, $html);
if ( $message_id === null ) {
  // Locked between the check above and now.
  api_send(['error' => 'forbidden', 'reason' => chat_post_refusal($uid, $room_id), 'message' => "You can't post in this room."], 403);
}
chat_mark_read($uid, $room_id);

// The stored message, read back as the message list sends it.
$rows = chat_window_messages($room_id, WHOLE_ROOM, $message_id - 1, $message_id + 1, 1);
api_send([
  'message' => chat_api_message($rows[0], $room_id, $uid),
  'post_limit' => chat_post_limit($uid, $room_id),
]);
