-- game_lock_for_edit: the checks every moderator tool starts with, on the
-- locked game row, so nothing changes between the check and the change.
--
-- Access: none
-- Called by: the step 5.5 procedures that change a game, inside their
--   transactions (inventory: werewolf/edit_game.php's opening checks)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_moderators_only:
--   1 for the tools the old pages gave the game's moderators only (open
--   sign-up, the vote counter), 0 for every editor (perm_can_edit_game: the
--   moderators, and level 1-2 once the game is Finished)
-- Returns: OUT p_status: the game's own status (a sub-thread's is 'Sub-Thread')
-- Errors: game_not_found; game_canceled (canceling is final); not_editor;
--   moderators_only
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_lock_for_edit`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_moderators_only tinyint, OUT p_status varchar(20))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The checks every moderator tool starts with, on the locked game row, so nothing changes between the check and the change.'
BEGIN
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET p_status = NULL;
  SET p_status = NULL;
  SELECT status INTO p_status FROM Games WHERE id = p_game_id FOR UPDATE;
  IF p_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF p_status = 'Canceled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_canceled';
  END IF;
  IF p_moderators_only THEN
    IF perm_active_level(p_user_id) IS NULL OR NOT perm_is_moderator(p_user_id, p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderators_only';
    END IF;
  ELSEIF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_editor';
  END IF;
END
