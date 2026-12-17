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
include_once __DIR__ . '/../php/avatar.php';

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
 * The rooms the chat list offers $uid, before the per-room checks (chat_room_access):
 * rooms you're a member of, plus every room of a game you moderate, in games In
 * Progress (and sub-threads whose main game is In Progress). Shared by
 * chat_rooms.php and chat_updates.php, so both always cover the same rooms.
 *
 * @return list<array{id: string, game_id: string, name: string, game_title: string, member: string, alias: ?string, last_view: ?string, masked: string}>
 */
function chat_listed_rooms(int $uid): array {
  $result = db_query(
    "select r.id, r.game_id, r.name, g.title as game_title,
            cu.user_id is not null as member, cu.alias, cu.last_view,
            exists(select 1 from Chat_users a where a.room_id = r.id
                    and coalesce(a.alias, '') not in ('', ?)) as masked
       from Chat_rooms r
       join Games g on g.id = r.game_id
       left join Games parent on parent.id = g.parent_game_id
       left join Chat_users cu on cu.room_id = r.id and cu.user_id = ?
      where ( cu.user_id is not null
              or exists(select 1 from Moderators m where m.game_id = r.game_id and m.user_id = ?) )
        and ( g.status = 'In Progress'
              or (g.status = 'Sub-Thread' and parent.status = 'In Progress') )
      order by g.id, r.name",
    [HIDDEN_ALIAS, $uid, $uid]
  );
  $rows = [];
  while ( $result instanceof mysqli_result && ($r = mysqli_fetch_assoc($result)) ) {
    $rows[] = $r;
  }
  return $rows;
}

/**
 * A row from chat_window_messages() as the app's ChatMessage (mobile/src/api/types.ts).
 * Game actions are sent as stored, with action null, until step 6.
 *
 * The author's BGG avatar is sent only when they post under their own name: never
 * under an alias or as a hidden member, where a picture would show who it is. (Its
 * file name starts with the user id; that tells nothing the real name doesn't.)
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
      'avatar' => ( $row['own_name'] && $user_id !== CASSY_USER_ID ) ? avatar_url($row['avatar']) : null,
    ],
  ];
}

/**
 * The post limit shown for $room_id (PostLimit), or null when none is set: the
 * room's limit, else yours. Each post counts it down (chat_post_message()); at 0
 * the database locks the room or your place, so you can't post (cannot_post_reason).
 */
function chat_post_limit(int $uid, int $room_id): ?array {
  $result = db_query("select r.max_post as room_max, r.remaining_post as room_remaining,
                             cu.max_post as my_max, cu.remaining_post as my_remaining
                        from Chat_rooms r left join Chat_users cu on cu.room_id = r.id and cu.user_id = ?
                       where r.id = ?", [$uid, $room_id]);
  $r = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $r ) {
    return null;
  }
  if ( $r['room_max'] !== null ) {
    return ['scope' => 'room', 'max' => (int) $r['room_max'], 'remaining' => max(0, (int) $r['room_remaining'])];
  }
  if ( $r['my_max'] !== null ) {
    return ['scope' => 'you', 'max' => (int) $r['my_max'], 'remaining' => max(0, (int) $r['my_remaining'])];
  }
  return null;
}
