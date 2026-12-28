-- chat_room_lock: a moderator sets a room's lock.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/chat/setup/rooms/:room/lock (inventory:
--   werewolf/configure_chat_functions.php lock_room; rpc:lock_room)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id; p_lock:
--   Off, On (green: a reset or the dawn reset lifts it) or Secure (red: only
--   a moderator lifts it)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; bad_chat_value (another lock)
--
-- Changed on purpose (step 5.5, decision f): the old link stepped Off -> On
-- -> Secure -> Off, so a double click or two moderators at once undid each
-- other; this sets the value given.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_room_lock`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_lock varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator sets a room''s lock.'
BEGIN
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
  UPDATE Chat_rooms SET `lock` = p_lock WHERE id = p_room_id;
  CALL chat_setup_notify(p_game_id, p_room_id, NULL, 1);
  COMMIT;
END
