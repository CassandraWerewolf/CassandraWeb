<?php
// GET /api/chat_phases.php?room_id=N: when each phase of the room's game began,
// oldest first, for the Day/Night labels between messages in the app's chat.
//
// From Game_day_log (sql/migrations/2026-12-game-day-log.sql): the moderator's dawn
// and dusk posts, or a phase set by hand. Night 0 is left out: the chat before the
// first dawn gets no label. A sub-thread with no log of its own uses its main
// game's, where the moderator posts the dawns (as games.php does for deadlines).
//
// You may read a room's phases exactly when you may read the room (chat_room_access,
// as chat_messages.php). Sends only what mobile/src/api/types.ts describes
// (ChatPhase): started_at in UTC.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/_chat.php';

$me = api_start(['GET']);
$uid = (int) $me['id'];

$room_id = perm_id($_GET['room_id'] ?? null);
if ( $room_id <= 0 ) {
  api_fail(400, 'bad_request', 'Which room? Send room_id.');
}

// The same answer for a room that doesn't exist as for one you can't read.
$access = chat_room_access($uid, $room_id);
if ( $access === null ) {
  api_fail(403, 'forbidden', "You can't read that room.");
}

/** @return list<array{phase: string, day: string, change_time: string}> */
function chat_phase_rows(int $game_id): array {
  $result = db_query(
    'select phase, day, change_time from Game_day_log where game_id = ? and day > 0 order by change_time, id',
    [$game_id]
  );
  return $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
}

$game_id = $access['game_id'];
$rows = chat_phase_rows($game_id);
if ( ! $rows ) {
  $game = mysqli_fetch_assoc(db_query('select status, parent_game_id from Games where id = ?', [$game_id]));
  if ( $game && $game['status'] === 'Sub-Thread' && $game['parent_game_id'] !== null ) {
    $rows = chat_phase_rows((int) $game['parent_game_id']);
  }
}

api_send(array_map(fn($r) => [
  'phase' => $r['phase'],
  'day' => (int) $r['day'],
  'started_at' => chat_api_time($r['change_time']),
], $rows));
