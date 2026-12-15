<?php
// Canceling a game in Sign-up (issue #91). cancel_game.php calls this when a
// moderator cancels; the stale-game job calls it when the deadline passes.
//
// A Canceled game drops off every sign-up list, can't be joined
// (sign_me_up.php wants Sign-up) and can't be edited (php/permissions.php).

include_once __DIR__ . '/db.php';
include_once __DIR__ . '/common.php';
include_once __DIR__ . '/bgg.php';

/**
 * Cancel the game if it is still in Sign-up. Returns false when it wasn't (it
 * started, was canceled already, or doesn't exist), and then changes nothing.
 */
function game_cancel(int $game_id): bool {
  $result = db_query("select thread_id, player_list_id from Games where id = ? and status = 'Sign-up'", [$game_id]);
  $game = $result ? mysql_fetch_assoc($result) : null;
  if ( ! $game ) {
    return false;
  }

  // "and status" again: if two requests race, only one cancels.
  db_query("update Games set status = 'Canceled' where id = ? and status = 'Sign-up'", [$game_id]);
  if ( mysqli_affected_rows(__mysql_compat_link()) !== 1 ) {
    return false;
  }

  // The front page's cached lists and this game's cached rows. The cache lives
  // in the web container's memory, so bin/stale_games.php (scripts container)
  // can't reach it; it doesn't need to, as the front page already hides the
  // stale games it cancels.
  if ( PHP_SAPI !== 'cli' ) {
    $cache = init_cache();
    foreach ( array('game-counts', 'games-signup-list', 'games-signup-fast-list', 'games-signup-swf-list') as $list ) {
      $cache->remove($list, 'front');
    }
    foreach ( array('front-signup-', 'front-signup-fast-', 'front-signup-swf-') as $prefix ) {
      $cache->clean($prefix . quote_smart($game_id));
    }
  }

  // Cassandra's sign-up post in the game thread (the one edit_playerlist_post()
  // keeps up to date) now says so. Editing it, rather than replying, doesn't
  // bump the thread or notify its subscribers. Very old games may not have one.
  if ( ! empty($game['player_list_id']) ) {
    BGG::authAsCassy()->edit_post($game['player_list_id'], "This game has been canceled. Sign-ups are closed.\n");
  }

  return true;
}
