-- game_full_since_update: when a game in Sign-up last filled up, for the
-- stale-game rule (game_stale_reason: a game full for 30 days is stale).
--
-- Access: none
-- Called by: am_step_apply, game_seat_add, game_seat_remove, game_set_details,
--   seat_remove_deleted, signup_join and signup_leave (inventory: werewolf/php/bgg.php
--   edit_playerlist_post, which did this on every join, leave and moderator
--   change)
-- Parameters: p_game_id
-- Returns: nothing
-- Errors: none
--
-- As the old code: now while the game is full, NULL when it isn't. Only for
-- games in Sign-up; others keep theirs.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_full_since_update`(IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'When a game in Sign-up last filled up, for the stale-game rule (game_stale_reason: a game full for 30 days is stale).'
BEGIN
  DECLARE v_full tinyint DEFAULT game_is_full(p_game_id);
  UPDATE Games SET full_since = IF(v_full, NOW(), NULL) WHERE id = p_game_id AND status = 'Sign-up';
END
