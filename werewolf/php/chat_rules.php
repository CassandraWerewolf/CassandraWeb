<?php
// chat_rules.php: the one copy of the game chat rules, shared by the chat pages
// (get_game_chat.php, game_chat_functions.php) and the mobile app's API.
//
// Moved here unchanged from those pages; each function says where it came from.
// Read windows: every member has an open time and an optional close time per
// room, and only sees messages inside that window. The live chat
// (get_game_chat.php) counts a message posted exactly at the open or close
// second as inside; the "View Entire Chat" view (display_chat) does not, and
// keeps its own query.

include_once __DIR__ . '/db.php';

/**
 * Why $user_id may not post in $room_id, or null when they may.
 * From chat_user_can_post (get_game_chat.php, #56). The checks:
 *   - not a member of the room: 'not_member';
 *   - the room is locked: 'room_locked'; your place in it is: 'you_locked';
 *   - your read window has closed (the page shows that as locked): 'window_closed';
 *   - the game (or, for a sub-thread, its parent) is Finished: 'game_finished';
 *   - it hasn't started (not In Progress) and you aren't its moderator: 'game_not_started'.
 * Post limits: each post counts down the room's and the poster's remaining posts
 * (chat_post_message()). When one reaches 0, database triggers (Chat_rooms_bu,
 * Chat_users_bu) lock the room or the member's place, which shows up here as
 * 'room_locked' or 'you_locked'.
 */
function chat_post_refusal(int $user_id, int $room_id): ?string {
  $result = db_query("select g.status, parent.status as parent_status, r.`lock` as room_lock, cu.`lock` as user_lock,
      (cu.close is not null and cu.close < now()) as window_closed,
      exists(select 1 from Moderators m where m.user_id=cu.user_id and m.game_id=g.id) as is_mod
    from Chat_users cu
      join Chat_rooms r on r.id=cu.room_id
      join Games g on g.id=r.game_id
      left join Games parent on parent.id=g.parent_game_id
    where cu.user_id=? and cu.room_id=?", [$user_id, $room_id]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $row ) {
    return 'not_member';
  }
  if ( $row['room_lock'] != "Off" ) {
    return 'room_locked';
  }
  if ( $row['user_lock'] != "Off" ) {
    return 'you_locked';
  }
  if ( $row['window_closed'] ) {
    return 'window_closed';
  }
  $status = ( $row['status'] == "Sub-Thread" ) ? $row['parent_status'] : $row['status'];
  if ( $status == "In Progress" ) {
    return null;
  }
  if ( $status == "Finished" ) {
    return 'game_finished';
  }
  return $row['is_mod'] ? null : 'game_not_started';
}

/** May $user_id post in $room_id? See chat_post_refusal(). */
function chat_user_can_post($user_id, $room_id) {
  return chat_post_refusal((int) $user_id, (int) $room_id) === null;
}

/**
 * $user_id's read window in $room_id, or null when they aren't a member.
 * From get_game_chat.php and display_chat (game_chat_functions.php).
 *   last_view: one second before their last view of the room
 *   open, close: the window; close is now while the window has no end
 *   eye: 'open', or 'close' once the window has closed
 *
 * @return array{last_view: string, open: string, close: string, eye: string}|null
 */
function chat_read_window(int $user_id, int $room_id): ?array {
  $result = db_query("select date_sub(last_view, interval 1 second) as last_view, open, if(close is null, now(), close) as close, if(close is null, 'open', if(close < now(), 'close', 'open')) as eye from Chat_users where room_id=? and user_id=?", [$room_id, $user_id]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  return $row ?: null;
}

/**
 * The room's messages inside a read window (chat_read_window()), oldest first,
 * as the live chat shows them (get_game_chat.php): a message at the open or close
 * second counts as inside. The author's name is their alias in this room, else
 * their user name; the colour is their colour in this room (black when they
 * aren't a member, as for Cassy's posts). A hidden member's name is "<!-- invis -->".
 *
 * $after_id: only messages with a higher id. $before_id with $limit: the newest
 * $limit messages with a lower id (for scrolling back through the history).
 *
 * own_name is 1 when the poster has no alias in the room (name is their own), and
 * avatar is their Bio.avatar: the app's API shows an avatar only then (api/_chat.php).
 *
 * @return list<array{id: int, user_id: int, name: string, color: string, message: string, post_time: string, own_name: string, avatar: ?string}>
 */
function chat_window_messages(int $room_id, array $window, int $after_id = 0, ?int $before_id = null, ?int $limit = null): array {
  $sql = "select Chat_messages.id, Chat_messages.user_id, coalesce(alias,name) as name, IFNULL(color,'#000000') as color, message, post_time,
           Chat_users.alias is null as own_name, Bio.avatar
    from Chat_messages inner join Users on Chat_messages.user_id=Users.id
      left join Chat_users on Chat_users.user_id=Users.id and Chat_messages.room_id = Chat_users.room_id
      left join Bio on Bio.user_id = Users.id
    where Chat_messages.room_id=? and Chat_messages.id > ? and (post_time >= ? and post_time <= ?)";
  $params = [$room_id, $after_id, $window['open'], $window['close']];
  if ( $before_id !== null ) {
    $sql .= " and Chat_messages.id < ?";
    $params[] = $before_id;
  }
  if ( $limit !== null ) {
    // The newest $limit of them, turned back into oldest first below.
    $sql .= " order by Chat_messages.id desc limit " . max(0, $limit);
  } else {
    $sql .= " order by Chat_messages.id";
  }
  $result = db_query($sql, $params);
  $rows = [];
  while ( $result instanceof mysqli_result && ($row = mysqli_fetch_assoc($result)) ) {
    $row['id'] = (int) $row['id'];
    $row['user_id'] = (int) $row['user_id'];
    $rows[] = $row;
  }
  return $limit !== null ? array_reverse($rows) : $rows;
}

/**
 * The members of $room_id that $viewer_id is shown, in name order: alias (else
 * user name), colour, and whether they were active in the last 3 seconds.
 * From list_players (game_chat_functions.php):
 *   - a viewer whose window has closed and whose place is locked sees nobody;
 *   - hidden members ("<!-- invis -->") are never shown;
 *   - nor are members whose window has closed while their place is locked.
 *
 * @return list<array{name: string, color: string, available: string}>
 */
function chat_visible_members(int $room_id, int $viewer_id): array {
  $result = db_query("select close, `lock` from Chat_users where room_id=? and user_id=?", [$room_id, $viewer_id]);
  $viewer = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( $viewer && $viewer['close'] != "" && $viewer['lock'] == 'On' ) {
    return [];
  }
  $result = db_query("select coalesce(alias,name) as name, color, max_post, remaining_post, if(last_view>(date_sub(now(), interval 3 second)),'(online)','') as available, Chat_users.lock, close from Chat_users, Users where Chat_users.user_id=Users.id and room_id=? order by name asc", [$room_id]);
  $members = [];
  while ( $result instanceof mysqli_result && ($player = mysqli_fetch_assoc($result)) ) {
    if ( $player['name'] == '<!-- invis -->' || ($player['lock'] != 'Off' && $player['close'] != '') ) {
      continue;
    }
    $members[] = ['name' => $player['name'], 'color' => $player['color'], 'available' => $player['available']];
  }
  return $members;
}

/**
 * How many messages in $room_id $user_id hasn't seen: posted after their last
 * view and inside their read window. From chat_room_list (game_chat_functions.php).
 */
function chat_unread_count(int $user_id, int $room_id): int {
  $result = db_query("select count(*) from Chat_messages, Chat_users
    where Chat_messages.room_id=Chat_users.room_id and Chat_messages.room_id=? and Chat_users.user_id=?
      and post_time > last_view and post_time >= open and post_time <= if(close is null, now(), close)", [$room_id, $user_id]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_row($result) : null;
  return $row ? (int) $row[0] : 0;
}

/**
 * Post $html (already through chat_markup() and safe_html()) to $room_id as
 * $user_id, when chat_user_can_post() allows it. Post limits are counted down for
 * everyone but the game's moderators; at 0 the database locks the room or the
 * poster's place (see chat_post_refusal()). From
 * get_game_chat.php. Returns the new message's id, or null when posting isn't allowed.
 */
function chat_post_message(int $user_id, int $room_id, string $html): ?int {
  if ( ! chat_user_can_post($user_id, $room_id) ) {
    return null;
  }
  db_query("insert into Chat_messages (room_id, user_id, message, post_time) values (?, ?, ?, now())", [$room_id, $user_id, $html]);
  $message_id = (int) mysql_insert_id();
  // Is the poster a moderator of the room's game? (the first row of Users_game_all)
  $result = db_query("select `type` from Users_game_all, Chat_rooms where Users_game_all.game_id = Chat_rooms.game_id and Chat_rooms.id=? and user_id=?", [$room_id, $user_id]);
  if ( mysql_result($result,0,0) != "moderator" ) {
    db_query("update Chat_rooms set remaining_post = remaining_post-1 where id=?", [$room_id]);
    db_query("update Chat_users set remaining_post = remaining_post-1 where room_id=? and user_id=?", [$room_id, $user_id]);
  }
  return $message_id;
}

/**
 * Mark $room_id read for $user_id: their last view becomes now while their read
 * window is open, else the moment it closed. Nothing changes for someone who
 * isn't a member. From get_game_chat.php.
 */
function chat_mark_read(int $user_id, int $room_id): void {
  $window = chat_read_window($user_id, $room_id);
  if ( $window === null ) {
    return;
  }
  if ( $window['eye'] == "open" ) {
    db_query("update Chat_users set last_view=now() where user_id=? and room_id=?", [$user_id, $room_id]);
  } else {
    db_query("update Chat_users set last_view=? where user_id=? and room_id=?", [$window['close'], $user_id, $room_id]);
  }
}

/** Mark every room of the game as read for $user_id. From get_game_chat.php. */
function mark_all_read($user_id, $game_id) {
  db_query("update Chat_users set last_view=now() where user_id=? and room_id in (select id from Chat_rooms where game_id=?)", [$user_id, $game_id]);
}

/**
 * Discord-style formatting for a chat message: **bold**, *italic* or _italic_,
 * ***both***, __underline__ and ~~strike~~ become <b>, <i>, <u> and <strike>, and line breaks
 * become <br>. Run it once on the text as typed, before safe_html(). The rules:
 *   - the opening marker starts a word and the closing marker ends one, so
 *     snake_case_names and 2*3*4 stay as typed;
 *   - there's no space just inside the markers ("* not this *" stays);
 *   - there's a letter or number between them, and words made only of
 *     punctuation (faces like *_* or ~_~) are never paired;
 *   - a pair stays on one line.
 * Nothing changes inside HTML tags or web addresses.
 */
function chat_markup(string $text): string {
  // Split off the parts to leave alone: HTML tags, web addresses, and words made
  // only of punctuation (faces like ~_~ or *-*, which must not pair up).
  $parts = preg_split('~(<[^>]*>|\b(?:https?://|www\.)[^\s<]+|(?<!\S)[!-/:;=-@\[-`{-\~]*[*_\~][!-/:;=-@\[-`{-\~]*(?!\S))~iu', $text, -1, PREG_SPLIT_DELIM_CAPTURE);
  if ( $parts === false ) {
    return $text; // not valid UTF-8: leave it to safe_html
  }
  // Longest markers first, so **bold** isn't read as two italics.
  $marks = [['***', '*', '<b><i>', '</i></b>'], ['**', '*', '<b>', '</b>'], ['__', '_', '<u>', '</u>'],
    ['~~', '~', '<strike>', '</strike>'], ['*', '*', '<i>', '</i>'], ['_', '_', '<i>', '</i>']];
  foreach ( $parts as $i => $part ) {
    if ( $i % 2 === 1 ) {
      continue; // a tag, an address or a face
    }
    foreach ( $marks as [$mark, $char, $open, $close] ) {
      $m = preg_quote($mark, '/');
      $c = preg_quote($char, '/');
      $part = preg_replace_callback(
        "/(?<![\\p{L}\\p{N}$c])$m(?=[^\\s$c])([^\\n]*?[^\\s$c])$m(?![\\p{L}\\p{N}$c])/u",
        fn($x) => preg_match('/[\p{L}\p{N}]/u', $x[1]) ? $open . $x[1] . $close : $x[0],
        $part) ?? $part;
    }
    $parts[$i] = preg_replace('/\r\n|\r|\n/', '<br>', $part); // Shift+Enter or the New Line button
  }
  return implode('', $parts);
}
