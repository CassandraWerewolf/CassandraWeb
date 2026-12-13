<?php
// api/_chat.php: shared by the chat endpoints (chat_rooms.php, chat_messages.php).
//
// Who may read a room comes from php/permissions.php, the main site's checks:
//   can_use_game_chat: the game's players (current or replaced) and moderators
//     while it runs; anyone logged in once it is Finished;
//   can_read_chat_room: the room's members and the game's moderators; anyone
//     logged in once the game is Finished.
// What a member reads is their read window (php/chat_rules.php). A moderator
// who isn't a member of a room, and anyone reading a Finished game, reads the
// whole room, as the main site's full-chat view shows it.
//
// Chat data never carries user ids or the hidden-member marker: a message says
// only whether it is yours, another player's or Cassy's.
include_once __DIR__ . '/../php/permissions.php';
include_once __DIR__ . '/../php/chat_rules.php';
include_once __DIR__ . '/../php/game_deadlines.php';

/** Cassy, the site's own account ("Cassandra Project"), which posts game notices. */
const CASSY_USER_ID = 306;

/** The alias the site uses for hidden members. */
const HIDDEN_ALIAS = '<!-- invis -->';

/** A read window covering a room's whole history. */
const WHOLE_ROOM = ['open' => '1000-01-01 00:00:00', 'close' => '9999-12-31 23:59:59'];

/** A database time (game time zone) as an API time, e.g. "2026-12-12T23:00:00Z". */
function chat_api_time(?string $value): ?string {
  return api_time(deadline_datetime($value, new DateTimeZone(GAME_TZ)));
}

/**
 * May the logged-in user read $room_id? Returns the room's game id and the window
 * they read it through, or null when they may not.
 *
 * @return array{game_id: int, window: array, member: bool}|null
 */
function chat_room_access(int $uid, int $room_id): ?array {
  $game_id = record_game_id('Chat_rooms', $room_id);
  if ( $game_id === 0 || ! can_use_game_chat($game_id) || ! can_read_chat_room($room_id) ) {
    return null;
  }
  $window = chat_read_window($uid, $room_id);
  $finished = game_effective_status($game_id) === 'Finished';
  return [
    'game_id' => $game_id,
    'window' => ($window === null || $finished) ? WHOLE_ROOM : $window,
    'member' => $window !== null,
  ];
}

/**
 * A row from chat_window_messages() as the app's ChatMessage (mobile/src/api/types.ts).
 * Game actions are sent as stored, with action null, until step 6.
 */
function chat_api_message(array $row, int $room_id, int $uid): array {
  $user_id = (int) $row['user_id'];
  return [
    'id' => (int) $row['id'],
    'room_id' => $room_id,
    'post_time' => chat_api_time($row['post_time']),
    'message' => $row['message'],
    'action' => null,
    'from' => $user_id === $uid ? 'me' : ($user_id === CASSY_USER_ID ? 'cassy' : 'player'),
    'author' => [
      'name' => $row['name'] === HIDDEN_ALIAS ? null : $row['name'],
      'color' => $row['color'],
    ],
  ];
}
