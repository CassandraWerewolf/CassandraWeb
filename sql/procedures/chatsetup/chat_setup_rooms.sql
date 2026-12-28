-- chat_setup_rooms: the game's chat rooms as the moderator's setup page shows
-- them.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/chat/setup (inventory: werewolf/configure_chat_functions.php
--   list_chat_rooms, room_info; rpc:list_chat_rooms)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row per room, by name: id, name, lock (Off, On or Secure),
--   max_post (NULL: no limit), remaining_post, created, message_count
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_rooms`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game''s chat rooms as the moderator''s setup page shows them.'
BEGIN
  CALL chat_setup_check(p_user_id, p_game_id);
  SELECT r.id, r.name, r.`lock`, r.max_post, r.remaining_post, r.created,
         (SELECT COUNT(*) FROM Chat_messages m WHERE m.room_id = r.id) AS message_count
    FROM Chat_rooms r
   WHERE r.game_id = p_game_id
   ORDER BY r.name, r.id;
END
