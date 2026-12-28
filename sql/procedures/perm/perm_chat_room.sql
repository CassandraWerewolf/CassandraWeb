-- perm_chat_room: may the logged-in user read a chat room, and whose game is it?
--
-- Access: player, staff, admin
-- Called by: server/src/permissions.ts (inventory: werewolf/php/permissions.php)
-- Parameters: p_user_id: the logged-in user; p_room_id
-- Returns: one row: game_id (0: no such room), can_read (1 or 0)
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `perm_chat_room`(p_user_id int unsigned, p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'May the logged-in user read a chat room, and whose game is it?'
BEGIN
  SELECT perm_record_game('Chat_rooms', p_room_id) AS game_id,
         perm_can_read_chat_room(p_user_id, p_room_id) AS can_read;
END
