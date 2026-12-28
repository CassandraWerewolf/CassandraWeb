-- physics_notice: a line from Cassandra in a room (kind 'notice'), and its
-- live event.
--
-- Access: none
-- Called by: am_step_apply, physics_item_apply, physics_item_give,
--   physics_move_apply, physics_room_close, physics_room_open and
--   physics_seat_place (inventory: werewolf/configure_physics_functions.php
--   sys_message_to_chat, sys_message_to_modchat)
-- Parameters: p_game_id; p_room_id (NULL: nothing is posted); p_html: the
--   line, already safe HTML
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_notice`(
    IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_html mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A line from Cassandra in a room (kind ''notice''), and its live event.'
BEGIN
  IF p_room_id IS NOT NULL AND COALESCE(p_html, '') <> '' THEN
    INSERT INTO Chat_messages (room_id, user_id, seat_id, message, post_time, kind)
    VALUES (p_room_id, 306, NULL, p_html, NOW(), 'notice');
    CALL live_event_add('message', p_game_id, p_room_id, NULL, LAST_INSERT_ID(), NULL, NULL, NULL);
  END IF;
END
