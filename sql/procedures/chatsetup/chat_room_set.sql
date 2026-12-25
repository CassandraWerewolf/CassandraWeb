-- chat_room_set: a moderator renames a room or changes its post limit.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/chat/setup/rooms/:room (inventory:
--   werewolf/configure_chat_functions.php submit_edit_chat, the room part;
--   rpc:display_edit_dialog, rpc:room_edit_form)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id;
--   p_changes: a JSON object with any of name (trimmed; empty: "Unnamed Chat
--   Room") and maxPosts (null: no limit)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; bad_chat_value
--
-- A new limit keeps what has been used: the Chat_rooms_bu trigger moves the
-- remaining posts by the same amount (and locks or unlocks), as before.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_room_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_changes longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator renames a room or changes its post limit.'
BEGIN
  DECLARE v_has_name, v_has_max tinyint;
  DECLARE v_name longtext;
  DECLARE v_max bigint;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_changes IS NULL OR JSON_VALID(p_changes) = 0 OR JSON_TYPE(p_changes) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  SET v_has_name = JSON_EXISTS(p_changes, '$.name'),
      v_has_max = JSON_EXISTS(p_changes, '$.maxPosts'),
      v_name = JSON_VALUE(p_changes, '$.name'),
      v_max = JSON_VALUE(p_changes, '$.maxPosts');
  IF (v_has_name AND CHAR_LENGTH(v_name) > 100) OR (v_has_max AND (v_max < 0 OR v_max > 9999)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  UPDATE Chat_rooms
     SET name = IF(v_has_name, COALESCE(NULLIF(TRIM(v_name), ''), 'Unnamed Chat Room'), name),
         max_post = IF(v_has_max, v_max, max_post)
   WHERE id = p_room_id;
  CALL chat_setup_notify(p_game_id, p_room_id, NULL, 1);
  COMMIT;
END
