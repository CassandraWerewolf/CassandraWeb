<?php
// Who may see or change a game's data. The rules follow the secrecy pledge
// (secrecy_pledge.html):
//  - During a game only its moderators see everything.
//  - Only a chat room's members read it; once the game is Finished, all
//    chats are public.
//  - Admins (level 1-2) see a game's data only once it is Finished.
// php/agent.php checks these before any Ajax Agent function runs, and pages
// can call the same functions.
//
// All checks use the logged-in user from php/accesscontrol.php ($uid and
// $level), never a user ID sent by the browser.

// An ID sent by the browser: digits only (zero-padded is fine), otherwise 0.
function perm_id(mixed $value): int {
  if ( is_int($value) ) {
    return $value > 0 ? $value : 0;
  }
  if ( is_string($value) && $value !== '' && strlen($value) <= 10 && ctype_digit($value) ) {
    return (int) $value;
  }
  return 0;
}

// True for a logged-in user who isn't blocked (levels 1-3; level 0 is blocked).
function perm_logged_in(): bool {
  global $uid, $level;
  return isset($uid, $level) && (int) $uid > 0 && (int) $level >= 1 && (int) $level <= 3;
}

// A game's status, phase and day. A sub-thread's status is its parent's,
// since the parent decides whether the game is over.
function perm_game(int $game_id): ?array {
  if ( $game_id <= 0 ) {
    return null;
  }
  $result = db_query("select g.status, g.phase, g.day, p.status as parent_status from Games g left join Games p on p.id = g.parent_game_id where g.id = ?", [$game_id]);
  $row = $result ? mysql_fetch_assoc($result) : null;
  if ( ! $row ) {
    return null;
  }
  if ( $row['status'] === 'Sub-Thread' && $row['parent_status'] !== null ) {
    $row['status'] = $row['parent_status'];
  }
  return $row;
}

function game_effective_status(int $game_id): ?string {
  $game = perm_game($game_id);
  return $game === null ? null : $game['status'];
}

function perm_is_moderator(int $user_id, int $game_id): bool {
  $result = db_query("select 1 from Moderators where user_id = ? and game_id = ?", [$user_id, $game_id]);
  return $result && mysql_num_rows($result) > 0;
}

// A moderator of the game, or a level 1-2 admin once the game is Finished.
// Nobody edits a Canceled game: canceling is final. The same rule as
// show_game_stats.php, game_page.php and edit_game.php.
function can_edit_game(int $game_id): bool {
  global $uid, $level;
  if ( ! perm_logged_in() || $game_id <= 0 || game_effective_status($game_id) === 'Canceled' ) {
    return false;
  }
  if ( perm_is_moderator((int) $uid, $game_id) ) {
    return true;
  }
  return (int) $level <= 2 && game_effective_status($game_id) === 'Finished';
}

// A level 1 admin may close a game its moderators abandoned: set it to
// Finished and change nothing else. The Games_bu trigger sets end_date.
// Only a game that is itself In Progress: not a sign-up (the stale-game job
// cancels those), not a canceled game, and not a sub-thread row, whose
// status must stay Sub-Thread.
function can_close_game(int $game_id): bool {
  global $level;
  if ( ! perm_logged_in() || (int) $level !== 1 || $game_id <= 0 ) {
    return false;
  }
  $result = db_query("select status from Games where id = ?", [$game_id]);
  $row = $result ? mysql_fetch_row($result) : null;
  return $row !== null && $row[0] === 'In Progress';
}

// The game a chat room or physics record belongs to, or 0 if there's none.
function record_game_id(string $table, int $id): int {
  $tables = ['Chat_rooms', 'Locations', 'Exits', 'Items', 'Item_templates'];
  if ( ! in_array($table, $tables, true) || $id <= 0 ) {
    return 0;
  }
  $result = db_query("select game_id from `$table` where id = ?", [$id]);
  $row = $result ? mysql_fetch_row($result) : null;
  return $row ? (int) $row[0] : 0;
}

// For pages: stop with an error unless the logged-in user may edit the game.
// Run it before the page changes anything. error() (php/common.php) exits.
function require_game_editor(mixed $game_id): void {
  if ( ! can_edit_game(perm_id($game_id)) ) {
    error("You must be a moderator of this game to do that.");
  }
}

// For pages: stop unless the record (a chat room, location, exit, item or
// template ID from a form) belongs to game $game_id.
function require_record_in_game(string $table, mixed $id, mixed $game_id): void {
  $game_id = perm_id($game_id);
  if ( $game_id === 0 || record_game_id($table, perm_id($id)) !== $game_id ) {
    error("That doesn't belong to this game.");
  }
}

// For pages: a form field that points at another record (a location's chat
// room, an item's template, ...). Empty means "none" and is fine; anything
// else must belong to a game the logged-in user may edit, so a moderator
// can't link their game to another game's private chat room.
function require_editable_reference(string $table, mixed $id): void {
  if ( $id === null || $id === '' ) {
    return;
  }
  $game_id = $table === 'Games' ? perm_id($id) : record_game_id($table, perm_id($id));
  if ( ! can_edit_game($game_id) ) {
    error("That doesn't belong to a game you moderate.");
  }
}

// The game and, for a sub-thread, its parent game: a sub-thread's players
// and moderators are those of the main game.
function perm_game_family(int $game_id): array {
  if ( $game_id <= 0 ) {
    return [];
  }
  $result = db_query("select id, parent_game_id from Games where id = ?", [$game_id]);
  $row = $result ? mysql_fetch_assoc($result) : null;
  if ( ! $row ) {
    return [];
  }
  $ids = [(int) $row['id']];
  if ( (int) $row['parent_game_id'] > 0 ) {
    $ids[] = (int) $row['parent_game_id'];
  }
  return $ids;
}

// Is the logged-in user a player in one of these games, with a type from
// Players_all ('player', 'replacement', 'replaced')?
function perm_is_player_of(array $game_ids, array $types): bool {
  global $uid;
  foreach ( $game_ids as $id ) {
    $result = db_query("select type from Players_all where game_id = ? and user_id = ?", [$id, (int) $uid]);
    while ( $result && ($row = mysql_fetch_assoc($result)) ) {
      if ( in_array($row['type'], $types, true) ) {
        return true;
      }
    }
  }
  return false;
}

// A participant in the game: one of its moderators, or a player the
// moderator added, a replacement, or a player who was replaced (they keep
// reading the rooms they were in). Posting in the game's thread doesn't
// make someone a participant, and admins get no exception.
function is_game_participant(int $game_id): bool {
  global $uid;
  if ( ! perm_logged_in() ) {
    return false;
  }
  $family = perm_game_family($game_id);
  foreach ( $family as $id ) {
    if ( perm_is_moderator((int) $uid, $id) ) {
      return true;
    }
  }
  return perm_is_player_of($family, ['player', 'replacement', 'replaced']);
}

// Someone who holds a seat in this game now: a player or the latest
// replacement, not a player who was replaced and not a moderator. Only
// this game, not a sub-thread's parent: orders change this game's seats.
function is_current_player(int $game_id): bool {
  return perm_logged_in() && $game_id > 0 && perm_is_player_of([$game_id], ['player', 'replacement']);
}

// The game communications system: its participants while the game runs,
// anyone logged in once it is Finished.
function can_use_game_chat(int $game_id): bool {
  if ( ! perm_logged_in() || perm_game($game_id) === null ) {
    return false;
  }
  return game_effective_status($game_id) === 'Finished' || is_game_participant($game_id);
}

// For pages: stop unless the logged-in user may use the game's chat.
function require_game_chat(mixed $game_id): void {
  if ( ! can_use_game_chat(perm_id($game_id)) ) {
    error("Only this game's players and moderators can use its communications until the game is finished.");
  }
}

// May the logged-in user read this chat room? Its members and the game's
// editors may. Once the game is Finished, anyone logged in may.
function can_read_chat_room(int $room_id): bool {
  global $uid;
  if ( ! perm_logged_in() ) {
    return false;
  }
  $game_id = record_game_id('Chat_rooms', $room_id);
  if ( $game_id === 0 ) {
    return false;
  }
  if ( game_effective_status($game_id) === 'Finished' || can_edit_game($game_id) ) {
    return true;
  }
  $result = db_query("select 1 from Chat_users where room_id = ? and user_id = ?", [$room_id, (int) $uid]);
  return $result && mysql_num_rows($result) > 0;
}
?>
