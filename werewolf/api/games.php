<?php
// GET /api/games.php: the games In Progress where you hold a seat and are alive.
//
// A seat is yours when you are its player or its current replacement (the
// Players_all view): a player who was replaced out no longer sees the game.
// Sub-threads count when their parent game is In Progress (as perm_game does) and
// you hold a living seat in the sub-thread itself; threads without players of their
// own never show. A sub-thread with no deadline times of its own uses its parent's.
//
// Sends only what mobile/src/api/types.ts describes (Game). The tally is the one any
// logged-in user sees on the game's tally page.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/../php/game_deadlines.php';
include_once __DIR__ . '/../php/game_orders.php';

$me = api_start(['GET']);
$uid = (int) $me['id'];

const DEADLINE_COLUMNS = 'phase, deadline_speed, lynch_time, na_deadline, day_length, night_length, automod_nextdeadline, automod_phase_change';

$result = db_query(
  "select g.id, g.number, g.title, g.thread_id, g.phase, g.day, g.auto_vt, g.status,
          g.deadline_speed, g.lynch_time, g.na_deadline, g.day_length, g.night_length,
          g.automod_nextdeadline, g.automod_phase_change,
          parent.id as parent_id, parent.number as parent_number, parent.title as parent_title
     from Players_all pa
     join Players p on p.game_id = pa.game_id and p.user_id = pa.original_id
     join Games g on g.id = pa.game_id
     left join Games parent on parent.id = g.parent_game_id
    where pa.user_id = ?
      and pa.type in ('player', 'replacement')
      and coalesce(p.death_phase, '') in ('', 'Alive')
      and ( g.status = 'In Progress'
            or (g.status = 'Sub-Thread' and parent.status = 'In Progress') )
    order by coalesce(parent.start_date, g.start_date), g.id",
  [$uid]
);

$now = new DateTimeImmutable('now');
$games = [];
while ( $g = mysqli_fetch_assoc($result) ) {
  $id = (int) $g['id'];
  $parent_id = $g['status'] === 'Sub-Thread' && $g['parent_id'] !== null ? (int) $g['parent_id'] : null;

  $deadline = game_next_deadline($g, auto_dusk_days($id), $now);
  if ( $deadline === null && $parent_id !== null ) {
    // The sub-thread has no times of its own: its parent's times, in its own phase.
    $times = mysqli_fetch_assoc(db_query('select ' . DEADLINE_COLUMNS . ' from Games where id = ?', [$parent_id]));
    if ( $times ) {
      $times['phase'] = $g['phase'];
      $deadline = game_next_deadline($times, auto_dusk_days($parent_id), $now);
    }
  }

  $number = $g['number'] ?? ($parent_id !== null ? $g['parent_number'] : null);
  $games[] = [
    'id' => $id,
    'number' => $number === null ? null : (int) $number,
    'title' => $g['title'],
    'parent_title' => $parent_id !== null ? $g['parent_title'] : null,
    'thread_id' => (int) $g['thread_id'],
    'moderators' => game_moderators($id),
    'phase' => $g['phase'],
    'day' => (int) $g['day'],
    'next_deadline' => api_time($deadline),
    'auto_vt' => $g['auto_vt'],
    'tally' => game_tally($id, (int) $g['day']),
    // Your order state for the card's chip (php/game_orders.php).
    'action_status' => game_order_status($uid, $id),
  ];
}
api_send($games);

/** The game's Auto_dusk row (dusk days), or null when it has none. */
function auto_dusk_days(int $game_id): ?array {
  $row = mysqli_fetch_assoc(db_query('select mon, tue, wed, thu, fri, sat, sun from Auto_dusk where game_id = ?', [$game_id]));
  return $row ?: null;
}

/** @return list<string> the moderators' user names */
function game_moderators(int $game_id): array {
  $result = db_query('select u.name from Moderators m join Users u on u.id = m.user_id where m.game_id = ? order by u.name', [$game_id]);
  $names = [];
  while ( $row = mysqli_fetch_assoc($result) ) {
    $names[] = $row['name'];
  }
  return $names;
}

/**
 * The day's votes grouped by who was voted for, as the tally page shows them
 * (Tally_votes, the view behind Tally_display_lhlv / _lhv).
 *
 * @return list<array{votee: string, votes: list<array{voter: string, vote_count: int, unvoted: bool, nightfall: bool}>}>
 */
function game_tally(int $game_id, int $day): array {
  $result = db_query('select votee, voter, vote_count, unvoted, nightfall from Tally_votes where game_id = ? and day = ? order by vote_count', [$game_id, $day]);
  $rows = [];
  while ( $v = mysqli_fetch_assoc($result) ) {
    $rows[$v['votee']][] = [
      'voter' => $v['voter'],
      'vote_count' => (int) $v['vote_count'],
      'unvoted' => $v['unvoted'] === 'Yes',
      // Locked by a nightfall vote: it can't be changed, but it still counts (the tally page's '*').
      'nightfall' => $v['nightfall'] === 'Yes',
    ];
  }
  $tally = [];
  foreach ( $rows as $votee => $votes ) {
    $tally[] = ['votee' => (string) $votee, 'votes' => $votes];
  }
  return $tally;
}
