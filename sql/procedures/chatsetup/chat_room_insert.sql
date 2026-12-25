-- chat_room_insert: a new chat room row for a game (no places yet).
--
-- Access: none
-- Called by: chat_room_create; am_step_apply (automod's rooms), inside their
--   transactions
-- Parameters: p_game_id (Games.id); p_name (trimmed; NULL or empty: "Unnamed
--   Chat Room"); p_max_post (the room's post limit, NULL: none)
-- Returns: OUT p_room_id: the new room
-- Errors: none (the callers check the name's length and the limit)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_room_insert`(
    IN p_game_id int unsigned, IN p_name varchar(255), IN p_max_post int, OUT p_room_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Insert a game''s chat room row, no places (helper)'
BEGIN
  INSERT INTO Chat_rooms (game_id, name, max_post, remaining_post, created)
  VALUES (p_game_id, COALESCE(NULLIF(TRIM(p_name), ''), 'Unnamed Chat Room'), p_max_post, p_max_post, NOW());
  SET p_room_id = LAST_INSERT_ID();
END
