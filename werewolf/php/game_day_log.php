<?php
// game_day_log.php: when each phase of a game began (Game_day_log).
//
// One row per game, phase and day. The post collector (bin/insert_votes_db.pl)
// logs a dawn or dusk at the time the moderator posted it; a phase set by hand on
// the game page is logged here, at the time of the edit. The first time logged
// for a phase is kept. Times are US Central, like Posts.time_stamp.
// See sql/migrations/2026-12-game-day-log.sql.
include_once __DIR__ . '/db.php';

/**
 * Call just before saving a hand-set phase and day: logs that phase as starting
 * now, if it differs from the game's current one. The status form always sends
 * the phase and day, so an unchanged pair logs nothing.
 */
function game_day_log_manual(int $game_id, string $phase, int $day): void {
  if ( ! in_array($phase, ['day', 'night'], true) ) {
    return;
  }
  $result = db_query('select phase, day from Games where id = ?', [$game_id]);
  $game = $result ? mysqli_fetch_assoc($result) : null;
  if ( ! $game || ($game['phase'] === $phase && (int) $game['day'] === $day) ) {
    return;
  }
  db_query(
    'insert into Game_day_log (game_id, phase, day, change_time) values (?, ?, ?, now())
       on duplicate key update id = id',
    [$game_id, $phase, $day]
  );
}
