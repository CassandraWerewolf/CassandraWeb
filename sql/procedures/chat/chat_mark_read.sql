-- chat_mark_read: move your read pointer in a room forward, as you read.
--
-- Access: player, staff, admin
-- Called by: PUT /api/chat/rooms/:room/read (server/src/api/routes/chat.ts), as you scroll
--   (inventory: werewolf/php/chat_rules.php chat_mark_read,
--   werewolf/api/chat_read.php)
-- Parameters: p_user_id, p_room_id; p_up_to_id: the newest message you've
--   seen (NULL: everything you may read)
-- Returns: one row: last_read_id, unread_count (both NULL when you have no
--   place in the room: nothing changes, as before)
-- Errors: not_allowed (no such room, or you may not read it)
--
-- The pointer only moves forward, to the newest main-flow message inside your
-- read window that is at or before p_up_to_id; a window that has closed caps
-- it at its close, as the old chat did. The pointer is yours (Chat_reads), so
-- a replacement starts from their own, not the earlier player's. Thread replies have their own
-- pointers (chat_thread_mark_read).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_mark_read`(IN p_user_id int unsigned, IN p_room_id int unsigned, IN p_up_to_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Move your read pointer in a room forward, as you read.'
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_target int unsigned;
  DECLARE v_last int unsigned;
  DECLARE v_before int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  IF v_member THEN
    SET v_target = (SELECT MAX(m.id) FROM Chat_messages m
                     WHERE m.room_id = p_room_id AND m.thread_root_id IS NULL
                       AND (p_up_to_id IS NULL OR m.id <= p_up_to_id)
                       AND (v_from IS NULL OR m.post_time >= v_from)
                       AND (v_until IS NULL OR m.post_time <= v_until));
    IF v_target IS NOT NULL THEN
      START TRANSACTION;
      SET v_before = (SELECT rd.last_read_id FROM Chat_reads rd WHERE rd.user_id = p_user_id AND rd.room_id = p_room_id FOR UPDATE);
      INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (p_user_id, p_room_id, v_target)
        ON DUPLICATE KEY UPDATE last_read_id = GREATEST(last_read_id, VALUES(last_read_id));
      -- Only a pointer that moved tells your other tabs.
      IF v_target > COALESCE(v_before, 0) THEN
        CALL live_event_add('read', v_game_id, p_room_id, NULL, NULL, NULL, NULL, p_user_id);
      END IF;
      COMMIT;
    END IF;
  END IF;

  SET v_last = (SELECT rd.last_read_id FROM Chat_reads rd WHERE rd.user_id = p_user_id AND rd.room_id = p_room_id);
  SELECT IF(v_member, v_last, NULL) AS last_read_id,
         IF(v_member,
            (SELECT COUNT(*) FROM Chat_messages m
              WHERE m.room_id = p_room_id AND m.thread_root_id IS NULL
                AND m.id > COALESCE(v_last, 0)
                AND (v_from IS NULL OR m.post_time >= v_from)
                AND (v_until IS NULL OR m.post_time <= v_until)),
            NULL) AS unread_count;
END
