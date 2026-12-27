-- chat_thread_messages: one thread, as the logged-in user may read it: its
-- first message, then its replies, oldest first.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/threads/:root/messages (server/src/api/routes/chat.ts), the live stream (
--   step 4.7)
-- Parameters: p_user_id; p_root_id: the thread's first message; p_after_id,
--   p_before_id, p_limit: as chat_messages (the first message counts as one
--   of the rows)
-- Returns: rows as chat_messages (chat_message_rows)
-- Errors: not_allowed (no such message, or you may not read its room);
--   not_a_thread (the message is itself a thread reply); not_found (the first
--   message is outside your read window)
--
-- New in the rebuild (Todd, 2026-12-23: threads one level deep). A thread
-- follows its room's rules: the same read window applies to every reply.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_thread_messages`(
    IN p_user_id int unsigned, IN p_root_id int unsigned,
    IN p_after_id int unsigned, IN p_before_id int unsigned, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'One thread, as the logged-in user may read it: its first message, then its replies, oldest first.'
BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_is_reply boolean DEFAULT FALSE;
  DECLARE v_root_time datetime;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_room_id = NULL;

  SELECT m.room_id, m.thread_root_id IS NOT NULL, m.post_time INTO v_room_id, v_is_reply, v_root_time
    FROM Chat_messages m WHERE m.id = p_root_id;
  IF v_room_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  CALL chat_read_window(p_user_id, v_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF v_is_reply THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_a_thread';
  END IF;
  IF (v_from IS NOT NULL AND v_root_time < v_from) OR (v_until IS NOT NULL AND v_root_time > v_until) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_found';
  END IF;

  CALL chat_message_rows(p_user_id, v_room_id, p_root_id, v_from, v_until,
    perm_can_edit_game(p_user_id, v_game_id), perm_effective_status(v_game_id) <=> 'Finished',
    p_after_id, p_before_id, p_limit);
END
