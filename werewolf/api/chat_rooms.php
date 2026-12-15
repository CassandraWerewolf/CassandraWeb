<?php
// GET /api/chat_rooms.php: the chat rooms you can read in games In Progress
// (and sub-threads whose main game is In Progress).
//
// Your rooms, plus, for a game you moderate, its other rooms (Todd: moderators
// see every room). Each one passes the main site's checks first (api/_chat.php).
// A room you aren't a member of has no unread count, and you can't post in it.
//
// Sends only what mobile/src/api/types.ts describes (ChatRoom): members are
// shown as the main site lists them (chat_visible_members: no hidden members,
// no members who left), with no user ids.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

$me = api_start(['GET']);
$uid = (int) $me['id'];

$rooms = [];
foreach ( chat_listed_rooms($uid) as $r ) {
  $room_id = (int) $r['id'];
  $access = chat_room_access($uid, $room_id);
  if ( $access === null ) {
    continue;
  }
  $member = $access['member'];
  $alias = in_array($r['alias'], [null, '', HIDDEN_ALIAS], true) ? null : $r['alias'];
  // Members carry no ids: you are the one shown under your own name in this room.
  $my_name = $member && $r['alias'] !== HIDDEN_ALIAS ? ($alias ?? $me['name']) : null;
  $members = array_map(
    fn($m) => ['name' => $m['name'], 'color' => $m['color'], 'mine' => $m['name'] === $my_name],
    chat_visible_members($room_id, $uid)
  );

  $refusal = chat_post_refusal($uid, $room_id);

  $last = chat_window_messages($room_id, $access['window'], 0, null, 1);

  $rooms[] = [
    'id' => $room_id,
    'game_id' => (int) $r['game_id'],
    'game_title' => $r['game_title'],
    'name' => $r['name'],
    'members' => $members,
    'my_alias' => $alias,
    'masked' => (bool) $r['masked'],
    'last_view' => $member ? chat_api_time($r['last_view']) : null,
    'can_post' => $refusal === null,
    'cannot_post_reason' => $refusal,
    'post_limit' => chat_post_limit($uid, $room_id),
    'unread_count' => $member ? chat_unread_count($uid, $room_id) : 0,
    'last_message' => $last ? chat_api_message($last[0], $room_id, $uid) : null,
  ];
}
api_send($rooms);
