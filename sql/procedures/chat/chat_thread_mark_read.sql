-- chat_thread_mark_read: move your read pointer in a thread forward.
--
-- Access: player, staff, admin
-- Called by: PUT /api/chat/threads/:root/read (server/src/api/routes/chat.ts), as you read a thread
-- Parameters: p_user_id; p_root_id: the message that starts the thread;
--   p_up_to_id: the newest reply you've seen (NULL: every reply you may read)
-- Returns: one row: last_read_id, unread_count (both NULL when you aren't in
--   the thread: reading a thread doesn't join you to it)
-- Errors: not_allowed (no such message, or you may not read its room);
--   not_a_thread (the message is itself a thread reply)
--
-- You're in a thread once you start it, reply in it or are mentioned in it
-- (Chat_thread_reads; chat_post, step 4.5c-2 part B). The pointer only moves
-- forward, and never past your read window.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_thread_mark_read`(IN p_user_id int unsigned, IN p_root_id int unsigned, IN p_up_to_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Move your read pointer in a thread forward.'
BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_is_reply boolean DEFAULT FALSE;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_target int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_room_id = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SELECT m.room_id, m.thread_root_id IS NOT NULL INTO v_room_id, v_is_reply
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

  SET v_target = (SELECT MAX(m.id) FROM Chat_messages m
                   WHERE m.thread_root_id = p_root_id AND m.room_id = v_room_id
                     AND (p_up_to_id IS NULL OR m.id <= p_up_to_id)
                     AND (v_from IS NULL OR m.post_time >= v_from)
                     AND (v_until IS NULL OR m.post_time <= v_until));
  IF v_target IS NOT NULL THEN
    START TRANSACTION;
    UPDATE Chat_thread_reads SET last_read_id = v_target
     WHERE user_id = p_user_id AND root_id = p_root_id
       AND (last_read_id IS NULL OR last_read_id < v_target);
    IF ROW_COUNT() > 0 THEN
      CALL live_event_add('thread_read', v_game_id, v_room_id, p_root_id, NULL, NULL, NULL, p_user_id);
    END IF;
    COMMIT;
  END IF;

  SELECT tr.last_read_id,
         IF(tr.user_id IS NULL, NULL,
            (SELECT COUNT(*) FROM Chat_messages m
              WHERE m.thread_root_id = p_root_id AND m.room_id = v_room_id
                AND m.id > COALESCE(tr.last_read_id, 0)
                AND (v_from IS NULL OR m.post_time >= v_from)
                AND (v_until IS NULL OR m.post_time <= v_until))) AS unread_count
    FROM (SELECT 1) one
    LEFT JOIN Chat_thread_reads tr ON tr.user_id = p_user_id AND tr.root_id = p_root_id;
END
