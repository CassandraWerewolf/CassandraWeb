-- chat_place_lock: a moderator sets one place's lock.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/chat/setup/rooms/:room/places/:place/lock
--   (inventory: werewolf/configure_chat_functions.php lock_player; rpc:lock_player)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id,
--   p_place_id; p_lock: Off, On (green) or Secure (red)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; place_not_found; moderator_place; bad_chat_value
--
-- Changed on purpose (step 5.5, decision f): sets the value given, not the
-- next one in Off -> On -> Secure -> Off.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_lock`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned,
    IN p_lock varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator sets one place''s lock.'
BEGIN
  DECLARE v_moderator tinyint;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_lock IS NULL OR p_lock NOT IN ('Off', 'On', 'Secure') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  CALL chat_setup_place(p_game_id, p_room_id, p_place_id, 'limits', v_moderator);
  UPDATE Chat_users SET `lock` = p_lock WHERE id = p_place_id;
  CALL chat_setup_notify(p_game_id, p_room_id, p_place_id, 1);
  COMMIT;
END
