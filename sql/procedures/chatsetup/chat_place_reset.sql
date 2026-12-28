-- chat_place_reset: a moderator gives one member back their full post limit.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/rooms/:room/places/:place/reset
--   (inventory: werewolf/configure_chat_functions.php reset_user; rpc:reset_user)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id, p_place_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; place_not_found; moderator_place
--
-- As before: the remaining posts go back to the limit; the Chat_users_bu
-- trigger then lifts an On lock, never a Secure one. (The old page's button
-- sent an empty user id, so this reset never worked there.)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_reset`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator gives one member back their full post limit.'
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
  UPDATE Chat_users SET remaining_post = max_post WHERE id = p_place_id;
  CALL chat_setup_notify(p_game_id, p_room_id, p_place_id, 1);
  COMMIT;
END
