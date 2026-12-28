-- perm_can_close_game: may this user close a game its moderators abandoned
-- (set it to Finished, nothing else)? Only a level 1 admin, and only a game
-- that is itself In Progress: not a sign-up (the stale-game job cancels
-- those), not a canceled game, not a sub-thread row.
--
-- Access: none
-- Called by: game_edit_view, game_summary and perm_game (inventory:
--   werewolf/php/permissions.php, can_close_game)
-- Parameters: p_user_id (NULL: logged out), p_game_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_can_close_game`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'May this user close a game its moderators abandoned (set it to Finished, nothing else)? Only a level 1 admin, and only a game that is itself In Progress: not a sign-up (the stale-game job cancels those), not a canceled game, not a sub-thread row.'
BEGIN
  IF NOT (perm_active_level(p_user_id) <=> 1) THEN
    RETURN 0;
  END IF;
  RETURN EXISTS (SELECT 1 FROM Games g WHERE g.id = p_game_id AND g.status = 'In Progress');
END
