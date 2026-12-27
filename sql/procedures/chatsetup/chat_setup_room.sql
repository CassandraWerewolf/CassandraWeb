-- chat_setup_room: lock one room of the game for a change.
--
-- Access: none
-- Called by: chat_place_add, chat_place_lock, chat_place_remove,
--   chat_place_reset, chat_place_set, chat_place_window, chat_room_lock,
--   chat_room_reset and chat_room_set, after chat_setup_lock (inventory:
--   configure_chat.php require_record_in_game)
-- Parameters: p_game_id, p_room_id
-- Returns: nothing
-- Errors: room_not_found (no such room, or it belongs to another game)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_room`(
    IN p_game_id int unsigned, IN p_room_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Lock one room of the game for a change.'
BEGIN
  DECLARE v_id int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id = NULL;
  SELECT id INTO v_id FROM Chat_rooms WHERE id = p_room_id AND game_id = p_game_id FOR UPDATE;
  IF v_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room_not_found';
  END IF;
END
