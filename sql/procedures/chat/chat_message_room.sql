-- chat_message_room: the room a chat message is in, when you may read it.
--
-- Access: player, staff, admin
-- Called by: PUT /api/chat/messages/:id (server/src/api/routes/chat.ts):
--   an edit's @mentions are matched against that room's members, so the
--   names come from the message's own room, never one the browser names
-- Parameters: p_user_id, p_message_id
-- Returns: one row: room_id
-- Errors: not_allowed (no such message, or you may not read its room)
--
-- New in the rebuild. It tells nothing a reader of the room doesn't know.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_message_room`(IN p_user_id int unsigned, IN p_message_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The room a chat message is in, when you may read it.'
BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean DEFAULT FALSE;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  SELECT room_id INTO v_room_id FROM Chat_messages WHERE id = p_message_id;
  IF v_room_id IS NOT NULL THEN
    CALL chat_read_window(p_user_id, v_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  END IF;
  IF v_room_id IS NULL OR NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT v_room_id AS room_id;
END
