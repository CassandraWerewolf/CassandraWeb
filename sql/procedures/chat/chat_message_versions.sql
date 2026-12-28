-- chat_message_versions: the earlier versions of an edited chat message.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/messages/:id/versions (server/src/api/routes/chat.ts)
-- Parameters: p_user_id, p_message_id
-- Returns: one row per earlier version, oldest first: message (cleaned
--   HTML), replaced_at (when the next version replaced it); none when it was
--   never edited
-- Errors: not_allowed (no such message; you may not read its room; or you
--   may not see its versions); not_found (outside your read window)
--
-- New in the rebuild (Todd, 2026-12-23): the game's editors any time;
-- everyone who may read the room once the game is Finished. A hidden
-- message's versions stay editors-only, as its text.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_message_versions`(IN p_user_id int unsigned, IN p_message_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The earlier versions of an edited chat message.'
BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_time datetime;
  DECLARE v_hidden boolean;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  SELECT m.room_id, m.post_time, m.hidden_at IS NOT NULL INTO v_room_id, v_time, v_hidden
    FROM Chat_messages m WHERE m.id = p_message_id;
  IF v_room_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  CALL chat_read_window(p_user_id, v_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF (v_from IS NOT NULL AND v_time < v_from) OR (v_until IS NOT NULL AND v_time > v_until) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_found';
  END IF;
  IF NOT (perm_can_edit_game(p_user_id, v_game_id)
          OR (perm_effective_status(v_game_id) <=> 'Finished' AND NOT v_hidden)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  SELECT e.message, e.replaced_at FROM Chat_message_edits e WHERE e.message_id = p_message_id ORDER BY e.id;
END
