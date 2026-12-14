<?php
// game_orders.php: the one copy of the game order (game action) rules, shared by
// the chat page's order form (game_chat_functions.php), game_action.php and the
// mobile app's API (api/game_actions.php). Physics orders (moves, items) stay in
// game_action.php.
//
// A player's order settings live on their seat (Players): the actions they may
// send (ga_desc, comma-separated), who an action can target (game_action), whether
// a note box is shown (ga_text), their group (ga_group), and whether they have
// locked their orders for the day (ga_lock). A replacement uses the seat of the
// player they replaced (the Players_all view).
//
// The server checks every choice against what the form offers: the action is one
// of yours, the target is on your list, the day is the game's current day, you are
// alive and haven't locked, and each room is one the form lists. Callers check
// first that the user holds a seat in a game In Progress (is_current_player).
//
// Needs php/common.php (safe_html), which pages and the API include already.

include_once __DIR__ . '/db.php';

/**
 * Game_orders.cancel for a cancel made here: the row repeats the target and note
 * of the order it cancels, so the order log can say which one. Cancels made by
 * the old form (cancel = 1) carry whatever the form had selected, so the log
 * shows those as just "canceled". Automod only checks that cancel is set.
 */
const ORDER_CANCEL_WITH_DETAILS = 2;

/** The order form's value for a "Cancel <action>" choice in its action list. */
const ORDER_CANCEL_PREFIX = 'cancel:';

/** The longest note the Game_orders table keeps (user_text is varchar(255)). */
const ORDER_TEXT_MAX = 255;

/** Why each refusal from game_order_submit() / game_order_set_lock() happens, for people. */
const ORDER_REFUSALS = [
  'no_seat'          => "You aren't playing in this game.",
  'dead'             => "Dead players can't send game orders.",
  'locked'           => 'Your game actions are locked. Unlock them to make changes.',
  'bad_action'       => "That action isn't one of yours.",
  'target_required'  => 'Choose a target.',
  'daykill_at_night' => "Please input the players name now that the game is in night phase rather than the generic 'Daykill Victim' as your target",
  'bad_target'       => "That player can't be the target of this action.",
  'bad_text'         => "This action doesn't take a note.",
  'text_too_long'    => 'The note can be at most 255 characters.',
  'bad_room'         => "Orders can't be posted to that room.",
  'nothing_to_cancel' => 'There is no order for that action to cancel today.',
];

/**
 * The seat $user_id holds in $game_id, with its order settings and the game's
 * day and phase, or null when they hold none (from game_order_input).
 *
 * @return array{seat_id: int, day: int, phase: string, actions: list<string>, target_type: string,
 *               text: bool, group: ?string, locked: bool, alive: bool}|null
 */
function game_order_seat(int $user_id, int $game_id): ?array {
  $result = db_query("select p.user_id as seat_id, p.game_action, p.ga_desc, p.ga_text, p.ga_group, p.ga_lock,
      p.death_day, g.day, g.phase
    from Players_all pa
      join Players p on p.user_id=pa.original_id and p.game_id=pa.game_id
      join Games g on g.id=p.game_id
    where pa.user_id=? and pa.game_id=? and pa.type in ('player','replacement')
    limit 1", [$user_id, $game_id]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $row ) {
    return null;
  }
  // The form splits ga_desc on commas and offers each part as it is (leading
  // spaces included: they are part of the value sent back). Blank parts, left by
  // a trailing comma, would only be an empty choice, so they are dropped.
  $actions = [];
  foreach ( preg_split('/,/', (string) $row['ga_desc']) as $part ) {
    if ( trim($part) !== '' ) {
      $actions[] = $part;
    }
  }
  return [
    'seat_id' => (int) $row['seat_id'],
    'day' => (int) $row['day'],
    'phase' => (string) $row['phase'],
    'actions' => $actions,
    'target_type' => (string) $row['game_action'],
    'text' => $row['ga_text'] === 'on',
    'group' => ( $row['ga_group'] ?? '' ) !== '' ? (string) $row['ga_group'] : null,
    'locked' => $row['ga_lock'] !== null && $row['ga_lock'] !== '',
    // The form is hidden once a death day is set.
    'alive' => $row['death_day'] === null || $row['death_day'] === '',
  ];
}

/**
 * The players an action can target, in the form's order: "Today's Daykill Victim"
 * (id 0) first for a dead-target action by day, then players by name.
 *
 * @return list<array{id: int, name: string, status: string}> status Living, Dead or Daykill
 */
function game_order_targets(int $game_id, array $seat): array {
  $type = $seat['target_type'];
  if ( $type === 'none' ) {
    return [];
  }
  $targets = [];
  if ( $type === 'dead' && $seat['phase'] === 'day' ) {
    $targets[] = ['id' => 0, 'name' => "Today's Daykill Victim", 'status' => 'Daykill'];
  }
  $result = db_query("select Users.id, Users.name,
      if(death_phase='' or death_phase is null or death_phase='Alive','Living','Dead') as status
    from Players_r, Users
    where Players_r.user_id = Users.id and Players_r.game_id=? order by name", [$game_id]);
  while ( $user = mysqli_fetch_assoc($result) ) {
    if ( $type === 'alive' && $user['status'] === 'Dead' ) { continue; }
    if ( $type === 'dead' && $user['status'] === 'Living' ) { continue; }
    $targets[] = ['id' => (int) $user['id'], 'name' => (string) $user['name'], 'status' => (string) $user['status']];
  }
  return $targets;
}

/**
 * The rooms an order can be posted to: the game's rooms where you are a member and
 * neither the room nor your place in it is locked. "Mod chat -" rooms are ticked
 * by default.
 *
 * @return list<array{id: int, name: string, default: bool}>
 */
function game_order_rooms(int $user_id, int $game_id): array {
  $result = db_query("select id, name from Chat_rooms, Chat_users
    where Chat_rooms.id=Chat_users.room_id and Chat_rooms.`lock`='Off' and Chat_users.`lock`='Off'
      and user_id=? and game_id=? order by name", [$user_id, $game_id]);
  $rooms = [];
  while ( $room = mysqli_fetch_assoc($result) ) {
    $rooms[] = [
      'id' => (int) $room['id'],
      'name' => (string) $room['name'],
      'default' => (bool) preg_match('/Mod chat -/', (string) $room['name']),
    ];
  }
  return $rooms;
}

/**
 * Your orders that count today: for each action, the latest order today from you
 * (or, in a group, from anyone in your group); a cancelled latest order means none.
 * The same orders as the "Game Actions" summary (game_order_sumary).
 *
 * @return list<array{player: string, desc: string, target: string, text: string, cancelled: bool, at: string}>
 */
function game_order_current(int $user_id, int $game_id, array $seat): array {
  if ( $seat['group'] !== null ) {
    $result = db_query("select u.name as player, `desc`, target_id, t.name as target_name, user_text, cancel, last_updated
      from Game_orders left join Users t on t.id=Game_orders.target_id, Users u, Players, Players_all
      where u.id=Game_orders.user_id and Players.user_id=Players_all.original_id
        and Players_all.user_id=Game_orders.user_id and Players.game_id=Players_all.game_id
        and Players.game_id=Game_orders.game_id and Game_orders.game_id=? and day=? and ga_group=?
      order by last_updated desc, Game_orders.id desc", [$game_id, $seat['day'], $seat['group']]);
  } else {
    $result = db_query("select u.name as player, `desc`, target_id, t.name as target_name, user_text, cancel, last_updated
      from Game_orders left join Users t on t.id=Game_orders.target_id, Users u
      where u.id=Game_orders.user_id and Game_orders.game_id=? and Game_orders.user_id=? and day=?
      order by last_updated desc, Game_orders.id desc", [$game_id, $user_id, $seat['day']]);
  }
  $latest = [];
  while ( $row = mysqli_fetch_assoc($result) ) {
    // `desc` = ? in the summary compares as the column does: case and trailing spaces ignored.
    $key = strtolower(rtrim((string) $row['desc']));
    if ( ! isset($latest[$key]) ) {
      $latest[$key] = game_order_row($row);
    }
  }
  return array_values(array_filter($latest, fn($o) => ! $o['cancelled']));
}

/**
 * Your order history, newest first, grouped by day: your own orders and, in a
 * group, your group's (game_order_logx, as a player sees it).
 *
 * @return list<array{day: int, orders: list<array>}>
 */
function game_order_history(int $user_id, int $game_id, array $seat): array {
  $sql = "select p.name as player, ga_group, `desc`, target_id, t.name as target_name, user_text, cancel,
      last_updated, Game_orders.day as day
    from Game_orders left join Users t on t.id=Game_orders.target_id, Users p, Players_all, Players
    where Game_orders.user_id=p.id and Players_all.original_id=Players.user_id
      and Players_all.user_id=Game_orders.user_id and Players_all.game_id=Game_orders.game_id
      and Players.game_id=Players_all.game_id and Game_orders.game_id=?";
  if ( $seat['group'] !== null ) {
    $result = db_query("$sql and (p.id=? or ga_group=?) order by last_updated desc, Game_orders.id desc",
      [$game_id, $user_id, $seat['group']]);
  } else {
    $result = db_query("$sql and p.id=? order by last_updated desc, Game_orders.id desc", [$game_id, $user_id]);
  }
  $days = [];
  while ( $row = mysqli_fetch_assoc($result) ) {
    $day = (int) $row['day'];
    $days[$day] ??= ['day' => $day, 'orders' => []];
    $days[$day]['orders'][] = game_order_row($row);
  }
  return array_values($days);
}

/** One Game_orders row as an order. */
function game_order_row(array $row): array {
  $cancelled = $row['cancel'] !== null && $row['cancel'] !== '';
  // An old-style cancel's target and note are only what its form had selected.
  $details = ! $cancelled || (int) $row['cancel'] === ORDER_CANCEL_WITH_DETAILS;
  $target = '';
  if ( $details && $row['target_id'] !== null ) {
    $target = (int) $row['target_id'] === 0 ? 'Daykill Victim' : (string) ($row['target_name'] ?? '');
  }
  return [
    'player' => (string) $row['player'],
    'desc' => (string) $row['desc'],
    'target' => $target,
    'text' => $details ? (string) $row['user_text'] : '',
    'cancelled' => $cancelled,
    'at' => (string) $row['last_updated'],
    // For game_order_submit() only; the API leaves it out.
    'target_id' => $details && $row['target_id'] !== null ? (int) $row['target_id'] : null,
  ];
}

/**
 * The order for $desc that counts today and so can be cancelled, or null. The
 * order form lists one "Cancel ..." choice for each (game_order_input).
 */
function game_order_cancellable(int $user_id, int $game_id, array $seat, string $desc): ?array {
  foreach ( game_order_current($user_id, $game_id, $seat) as $order ) {
    if ( strtolower(rtrim($order['desc'])) === strtolower(rtrim($desc)) ) {
      return $order;
    }
  }
  return null;
}

/**
 * Your order state for a game card: whether you have actions, whether any order
 * counts today, and whether you have locked. Null when you hold no seat.
 *
 * action_count is how many actions you have; order_count is how many of them have
 * an order that counts today (yours or your group's), so a card can show none,
 * some or all orders in. An order for an action you no longer have isn't counted.
 *
 * @return array{has_actions: bool, submitted: bool, locked: bool, action_count: int, order_count: int}|null
 */
function game_order_status(int $user_id, int $game_id): ?array {
  $seat = game_order_seat($user_id, $game_id);
  if ( $seat === null ) {
    return null;
  }
  // Actions compare as game_order_current() keys them: case and trailing spaces ignored.
  $key = fn(string $desc): string => strtolower(rtrim($desc));
  $actions = array_unique(array_map($key, $seat['actions']));
  $current = game_order_current($user_id, $game_id, $seat);
  $ordered = array_unique(array_map(fn($o) => $key((string) $o['desc']), $current));
  return [
    'has_actions' => count($actions) > 0,
    'submitted' => count($current) > 0,
    'locked' => $seat['locked'],
    'action_count' => count($actions),
    'order_count' => count(array_intersect($actions, $ordered)),
  ];
}

/**
 * Submit or cancel an order (game_action.php): records a Game_orders row and posts
 * "<b>action target note</b>" (or "<b>Canceled action target note</b>") to each chosen room.
 *
 * $target_id is null for no target; 0 is "Today's Daykill Victim". A cancel names
 * only the action: it cancels the order for that action that counts today (see
 * game_order_current()), and its post repeats that order's target and note; any
 * target or note sent with it is ignored. Returns ['refusal' => reason] (see ORDER_REFUSALS) or
 * ['order_id' => id, 'message_ids' => [room id => message id]].
 *
 * @param list<int> $room_ids
 */
function game_order_submit(int $user_id, int $game_id, string $desc, ?int $target_id, ?string $text,
                           array $room_ids, bool $cancel): array {
  $seat = game_order_seat($user_id, $game_id);
  if ( $seat === null ) {
    return ['refusal' => 'no_seat'];
  }
  if ( ! $seat['alive'] ) {
    return ['refusal' => 'dead'];
  }
  if ( $seat['locked'] ) {
    return ['refusal' => 'locked'];
  }
  if ( ! in_array($desc, $seat['actions'], true) ) {
    return ['refusal' => 'bad_action'];
  }

  $target_name = null;
  if ( $cancel ) {
    $cancelled = game_order_cancellable($user_id, $game_id, $seat, $desc);
    if ( $cancelled === null ) {
      return ['refusal' => 'nothing_to_cancel'];
    }
    // The cancel row and its post repeat the cancelled order's target and note.
    $target_id = $cancelled['target_id'];
    $target_name = $cancelled['target'] !== '' ? $cancelled['target'] : null;
    $text = $cancelled['text'];
  } elseif ( $target_id !== null ) {
    if ( $target_id === 0 && $seat['phase'] === 'night' ) {
      return ['refusal' => 'daykill_at_night'];
    }
    foreach ( game_order_targets($game_id, $seat) as $t ) {
      if ( $t['id'] === $target_id ) {
        $target_name = $target_id === 0 ? 'Daykill Victim' : $t['name'];
      }
    }
    if ( $target_name === null ) {
      return ['refusal' => 'bad_target'];
    }
  } elseif ( game_order_targets($game_id, $seat) !== [] ) {
    // The form always sends a target when it lists any.
    return ['refusal' => 'target_required'];
  }

  if ( ! $cancel && $text !== null && $text !== '' ) {
    if ( ! $seat['text'] ) {
      return ['refusal' => 'bad_text'];
    }
    // The text goes into chat rooms and the moderator's lists as HTML: clean it (php/common.php).
    $text = safe_html($text);
    if ( mb_strlen($text) > ORDER_TEXT_MAX ) {
      return ['refusal' => 'text_too_long'];
    }
  }

  $allowed_rooms = array_column(game_order_rooms($user_id, $game_id), 'id');
  $room_ids = array_values(array_unique(array_map('intval', $room_ids)));
  foreach ( $room_ids as $room_id ) {
    if ( ! in_array($room_id, $allowed_rooms, true) ) {
      return ['refusal' => 'bad_room'];
    }
  }

  // The action's name comes from the moderator's settings, but clean it too, as before.
  $stored_desc = $desc !== '' ? safe_html($desc) : $desc;
  db_query("insert into Game_orders (user_id, game_id, `desc`, target_id, user_text, cancel, day)
    values (?, ?, ?, ?, ?, ?, ?)",
    [$user_id, $game_id, $stored_desc, $target_id, $text ?? '', $cancel ? ORDER_CANCEL_WITH_DETAILS : null, $seat['day']]);
  $order_id = (int) mysql_insert_id();

  $order = $stored_desc . " ";
  if ( $target_name !== null ) {
    $order .= $target_name . " ";
  }
  $order .= $text ?? '';
  // A cancel reads "Canceled Kill Bob note", so the word can't run into the note.
  $message = "<b>" . ( $cancel ? "Canceled " . rtrim($order) : $order ) . "</b>";

  $message_ids = [];
  foreach ( $room_ids as $room_id ) {
    db_query("insert into Chat_messages (room_id, user_id, message, post_time) values (?, ?, ?, now())",
      [$room_id, $user_id, $message]);
    $message_ids[$room_id] = (int) mysql_insert_id();
  }
  return ['order_id' => $order_id, 'message_ids' => $message_ids];
}

/**
 * Lock or unlock your orders for the day (Players.ga_lock on the seat you hold
 * now). Only a living player can lock; anyone holding the seat can unlock.
 * Returns null when done, or a refusal reason (see ORDER_REFUSALS).
 */
function game_order_set_lock(int $user_id, int $game_id, bool $lock): ?string {
  $seat = game_order_seat($user_id, $game_id);
  if ( $seat === null ) {
    return 'no_seat';
  }
  if ( $lock && ! $seat['alive'] ) {
    return 'dead';
  }
  db_query("update Players set ga_lock=? where user_id=? and game_id=?",
    [$lock ? 1 : null, $seat['seat_id'], $game_id]);
  return null;
}
