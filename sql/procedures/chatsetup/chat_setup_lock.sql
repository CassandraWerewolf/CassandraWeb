-- chat_setup_lock: the checks every chat setup change starts with, on the
-- locked game row, so nothing changes between the check and the change.
--
-- Access: none
-- Called by: the step 5.5c procedures that change a game's chat rooms, inside
--   their transactions (inventory: werewolf/configure_chat.php's opening
--   checks)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor (game_lock_for_edit);
--   chat_setup_closed (the game, a sub-thread's main game, isn't in Sign-up
--   or In Progress)
--
-- As the old page: only while the game runs or signs up, and in practice only
-- its moderators (perm_can_edit_game adds levels 1-2 on Finished games only,
-- which this then refuses).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_lock`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The checks every chat setup change starts with, on the locked game row, so nothing changes between the check and the change.'
BEGIN
  DECLARE v_status varchar(20);
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF perm_effective_status(p_game_id) NOT IN ('Sign-up', 'In Progress') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'chat_setup_closed';
  END IF;
END
