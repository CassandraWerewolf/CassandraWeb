-- chat_setup_check: chat_setup_lock's checks for the setup reads, without
-- locking anything.
--
-- Access: none
-- Called by: chat_setup_rooms, chat_setup_places, chat_setup_people
--   (inventory: werewolf/configure_chat.php's opening checks)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_check`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'chat_setup_lock''s checks for the setup reads, without locking anything.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  SELECT status INTO v_status FROM Games WHERE id = p_game_id;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF v_status = 'Canceled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_canceled';
  END IF;
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_editor';
  END IF;
  IF perm_effective_status(p_game_id) NOT IN ('Sign-up', 'In Progress') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'chat_setup_closed';
  END IF;
END
