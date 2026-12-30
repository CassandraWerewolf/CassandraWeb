-- chat_threads: the threads the logged-in user is in (the Threads view), in
-- rooms they may still read, in running games as the chat list.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/threads (server/src/api/routes/chat.ts)
-- Parameters: p_user_id
-- Returns: one row per thread, the most recent reply first:
--   root_id, room_id, room_name, game_id, game_title
--   root_author, root_message   the first message's author (as chat_messages
--                               names them) and text; NULL when it is hidden
--                               and you aren't an editor of the room's game
--   root_hidden     1 when a moderator hid the first message
--   reply_count     replies inside your read window
--   unread_count    of those, the ones after your thread read pointer
--   last_reply_at   the newest of them; NULL: no reply you may read yet
-- Errors: none
--
-- New in the rebuild (Todd, 2026-12-23). You're in a thread once you reply in
-- it, are mentioned in it, or wrote its first message and someone replied
-- (Chat_thread_reads; chat_post). Each room's read window is chat_read_window's,
-- so a thread never shows more than its room would.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_threads`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The threads the logged-in user is in (the Threads view), in rooms they may still read, in running games as the chat list.'
BEGIN
  DECLARE v_done boolean DEFAULT FALSE;
  DECLARE v_room_id int unsigned;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE c_rooms CURSOR FOR
    SELECT DISTINCT tr.room_id
      FROM Chat_thread_reads tr
      JOIN Chat_rooms r ON r.id = tr.room_id
      JOIN Games g ON g.id = r.game_id
      LEFT JOIN Games parent ON parent.id = g.parent_game_id
     WHERE tr.user_id = p_user_id
       AND (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress'));
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = TRUE;

  -- Each room's read window, worked out by the same procedure as every read.
  DROP TEMPORARY TABLE IF EXISTS chat_threads_rooms;
  CREATE TEMPORARY TABLE chat_threads_rooms (
    room_id int unsigned NOT NULL PRIMARY KEY,
    reads_from datetime NULL,
    reads_until datetime NULL
  ) ENGINE=MEMORY;
  OPEN c_rooms;
  rooms: LOOP
    FETCH c_rooms INTO v_room_id;
    IF v_done THEN
      LEAVE rooms;
    END IF;
    CALL chat_read_window(p_user_id, v_room_id, v_game_id, v_readable, v_member, v_from, v_until);
    SET v_done = FALSE;
    IF v_readable THEN
      INSERT INTO chat_threads_rooms VALUES (v_room_id, v_from, v_until);
    END IF;
  END LOOP;
  CLOSE c_rooms;

  SELECT t.root_id, t.room_id, t.room_name, t.game_id, t.game_title,
         IF(t.root_hidden AND NOT t.editor, NULL, t.root_author) AS root_author,
         IF(t.root_hidden AND NOT t.editor, NULL, t.root_message) AS root_message,
         t.root_hidden, t.reply_count, t.unread_count, t.last_reply_at
    FROM (SELECT tr.root_id, tr.room_id, r.name AS room_name, r.game_id, g.title AS game_title,
                 IF(CAST(COALESCE(cs.alias, cp.alias, fs.alias, fp.alias, u.name) AS BINARY) = '<!-- invis -->', NULL, COALESCE(cs.alias, cp.alias, fs.alias, fp.alias, u.name)) AS root_author,
                 root.message AS root_message,
                 root.hidden_at IS NOT NULL AS root_hidden,
                 perm_can_edit_game(p_user_id, r.game_id) AS editor,
                 (SELECT COUNT(*) FROM Chat_messages m
                   WHERE m.thread_root_id = tr.root_id AND m.room_id = tr.room_id
                     AND (w.reads_from IS NULL OR m.post_time >= w.reads_from)
                     AND (w.reads_until IS NULL OR m.post_time <= w.reads_until)) AS reply_count,
                 (SELECT COUNT(*) FROM Chat_messages m
                   WHERE m.thread_root_id = tr.root_id AND m.room_id = tr.room_id
                     AND m.id > COALESCE(tr.last_read_id, 0)
                     AND (w.reads_from IS NULL OR m.post_time >= w.reads_from)
                     AND (w.reads_until IS NULL OR m.post_time <= w.reads_until)) AS unread_count,
                 (SELECT MAX(m.post_time) FROM Chat_messages m
                   WHERE m.thread_root_id = tr.root_id AND m.room_id = tr.room_id
                     AND (w.reads_from IS NULL OR m.post_time >= w.reads_from)
                     AND (w.reads_until IS NULL OR m.post_time <= w.reads_until)) AS last_reply_at,
                 root.post_time AS root_time
            FROM Chat_thread_reads tr
            JOIN chat_threads_rooms w ON w.room_id = tr.room_id
            JOIN Chat_rooms r ON r.id = tr.room_id
            JOIN Games g ON g.id = r.game_id
            JOIN Chat_messages root ON root.id = tr.root_id
            JOIN Users u ON u.id = root.user_id
            LEFT JOIN Chat_users cs ON cs.room_id = root.room_id AND cs.seat_id = root.seat_id
            LEFT JOIN Chat_users cp ON root.seat_id IS NULL AND cp.room_id = root.room_id AND cp.user_id = root.user_id
            LEFT JOIN Chat_former_places fs ON cs.id IS NULL AND fs.room_id = root.room_id AND fs.seat_id = root.seat_id
            LEFT JOIN Chat_former_places fp ON root.seat_id IS NULL AND cp.id IS NULL AND fp.room_id = root.room_id AND fp.user_id = root.user_id
           WHERE tr.user_id = p_user_id
             AND (w.reads_from IS NULL OR root.post_time >= w.reads_from)
             AND (w.reads_until IS NULL OR root.post_time <= w.reads_until)) t
   ORDER BY COALESCE(t.last_reply_at, t.root_time) DESC, t.root_id DESC;
  DROP TEMPORARY TABLE chat_threads_rooms;
END
