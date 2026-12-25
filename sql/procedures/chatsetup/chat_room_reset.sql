-- chat_room_reset: a moderator gives a room back its full post limit.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/rooms/:room/reset (inventory:
--   werewolf/configure_chat_functions.php reset_room; rpc:reset_room)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found
--
-- As before: the remaining posts go back to the limit (a room with no limit
-- is left as it is); the Chat_rooms_bu trigger then lifts an On lock, never
-- a Secure one.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_room_reset`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator gives a room back its full post limit.'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  UPDATE Chat_rooms SET remaining_post = max_post WHERE id = p_room_id;
  CALL chat_setup_notify(p_game_id, p_room_id, NULL, 1);
  COMMIT;
END
