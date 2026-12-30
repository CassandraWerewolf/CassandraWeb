-- chat_place_remove: a moderator takes a seat or a person out of a room.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/chat/setup/rooms/:room/places/:place
--   (inventory: werewolf/configure_chat_functions.php submit_edit_chat, an
--   unticked name, delete_chat_user)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id, p_place_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; place_not_found; moderator_place (moderators are in every
--   room)
--
-- Their lines stay, with the seat and who typed them, as the old delete left
-- them; they just can't read the room any more. The lines keep the alias and
-- color the place had (chat_place_delete), so they don't start showing who was
-- behind an alias.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_remove`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator takes a seat or a person out of a room.'
BEGIN
  DECLARE v_moderator tinyint;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  CALL chat_setup_place(p_game_id, p_room_id, p_place_id, 'limits', v_moderator);
  CALL chat_setup_notify(p_game_id, p_room_id, p_place_id, 1);
  CALL chat_place_delete(p_place_id);
  COMMIT;
END
