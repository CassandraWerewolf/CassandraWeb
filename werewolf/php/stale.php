<?php
// The stale rule for games in Sign-up, as SQL (issues #91 and the "starts when
// full" follow-up). The stale-game job (bin/stale_games.php) warns and cancels
// these games; the front page (werewolf/src/Games/Games.php) hides the "starts
// when full" ones. The mobile app works out the same rule itself, in
// mobile/src/lib/signups.ts (isStale): keep the two the same.
//
// A game in Sign-up that isn't an automod game is stale when:
//   - it has a start date that passed more than STALE_AFTER_DAYS days ago, or
//   - it starts when full, is full, and filled up (full_since) more than
//     FULL_STALE_DAYS days ago, or
//   - it starts when full, isn't full, and was created more than OPEN_STALE_DAYS
//     days ago. A starts-when-full game's start date is the day it was created
//     (create_a_game.php); a moderator who edits the date restarts the clock.

const STALE_AFTER_DAYS = 3;
const FULL_STALE_DAYS = 30;
const OPEN_STALE_DAYS = 365;

/** SQL: 1 when game $g has as many players as its limit; 0 when not, or no limit is set. */
function stale_full_sql(string $g): string {
  return "coalesce((select count(*) from Players sp where sp.game_id = $g.id) >= $g.max_players, 0)";
}

/** SQL: why game $g is stale: 'date', 'full' or 'open'; NULL when it isn't. Every
 *  test is wrapped in coalesce, so a missing date means "not stale", never NULL. */
function stale_reason_sql(string $g): string {
  $full = stale_full_sql($g);
  return "case when $g.status <> 'Sign-up' or $g.automod_id is not null then null
               when $g.swf = 'No' then
                 if(coalesce(datediff(now(), $g.start_date) > " . STALE_AFTER_DAYS . ", 0), 'date', null)
               when $full then
                 if(coalesce(datediff(now(), $g.full_since) > " . FULL_STALE_DAYS . ", 0), 'full', null)
               else
                 if(coalesce(datediff(now(), $g.start_date) > " . OPEN_STALE_DAYS . ", 0), 'open', null)
          end";
}

/** SQL: game $g is stale (true or false, never NULL). */
function stale_sql(string $g): string {
  return '((' . stale_reason_sql($g) . ') is not null)';
}
