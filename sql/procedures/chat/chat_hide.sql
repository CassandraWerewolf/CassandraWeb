-- chat_hide: a moderator hides a chat message, or shows it again.
--
-- Access: player, staff, admin
-- Called by: PUT /api/chat/messages/:id/hidden (server/src/api/routes/chat.ts)
-- Parameters: p_user_id, p_message_id; p_on: 1 to hide, 0 to show again
-- Returns: one row: message_id, hidden
-- Errors: not_allowed (no such message, or you aren't an editor of its
--   room's game)
--
-- New in the rebuild (Todd, 2026-12-23): no deleting; the game's editors
-- (perm_can_edit_game: its moderators, and admins once it is Finished) can
-- hide a message any time, Finished games included. Everyone else then sees
-- "hidden by the moderator": its text, author and earlier versions go only
-- to editors, for good (it may hold personal details, harassment or an
-- out-of-game leak). Hiding again keeps who hid it first.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_hide`(IN p_user_id int unsigned, IN p_message_id int unsigned, IN p_on boolean)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator hides a chat message, or shows it again.'
BEGIN
  DECLARE v_game_id int unsigned DEFAULT NULL;
  DECLARE v_room_id int unsigned;
  DECLARE v_root int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SELECT r.game_id, m.room_id, m.thread_root_id INTO v_game_id, v_room_id, v_root
    FROM Chat_messages m JOIN Chat_rooms r ON r.id = m.room_id WHERE m.id = p_message_id;
  IF v_game_id IS NULL OR NOT perm_can_edit_game(p_user_id, v_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  START TRANSACTION;
  IF p_on THEN
    UPDATE Chat_messages SET hidden_by = p_user_id, hidden_at = NOW() WHERE id = p_message_id AND hidden_at IS NULL;
  ELSE
    UPDATE Chat_messages SET hidden_by = NULL, hidden_at = NULL WHERE id = p_message_id AND hidden_at IS NOT NULL;
  END IF;
  IF ROW_COUNT() > 0 THEN
    CALL live_event_add('hide', v_game_id, v_room_id, v_root, p_message_id, NULL, NULL, NULL);
  END IF;
  COMMIT;
  SELECT p_message_id AS message_id, hidden_at IS NOT NULL AS hidden FROM Chat_messages WHERE id = p_message_id;
END
