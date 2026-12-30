-- chat_search: search a game's chat: the messages containing some text.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/chat/search (server/src/api/routes/chat.ts)
-- Parameters: p_user_id, p_game_id; p_text: what to find (2 to 100
--   characters once trimmed); p_before_id: only messages older than this one
--   (NULL: from the newest), for the next page; p_limit: how many (NULL: 50;
--   at most 100)
-- Returns: one row per message, newest first:
--   id, room_id, room_name, thread_root_id (NULL in the main flow),
--   post_time, message (cleaned HTML), sender, author_name, author_color,
--   avatar (as chat_messages)
-- Errors: not_allowed (no such game, or you may not search it: you aren't
--   an editor of it and it isn't Finished); bad_search (too short or long)
--
-- New in the rebuild (Todd, 2026-12-23 and 12-24): the game's editors any
-- time; everyone logged in once the game is Finished. It covers the game's
-- rooms and its sub-threads' rooms, each only as far as you may read it
-- (chat_read_window: rooms you can't read are left out, and each room only
-- inside your read window), and never a hidden message, not even for editors
-- (Todd: "only returns answers for rooms and unhidden messages that I can
-- see"). It matches what people typed: the text with its formatting tags
-- removed and its &amp; &lt; &gt; &quot; &nbsp; read back, so "font" doesn't
-- find a <font> tag. "Contains", ignoring case and accents (the column's
-- collation); % and _ are taken literally. Names aren't searched (no author
-- search: Todd, 2026-12-24).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_search`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_text varchar(400),
    IN p_before_id int unsigned, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Search a game''s chat: the messages containing some text.'
BEGIN
  DECLARE v_done boolean DEFAULT FALSE;
  DECLARE v_room_id int unsigned;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_text varchar(400) DEFAULT TRIM(COALESCE(p_text, ''));
  DECLARE v_like varchar(1000);
  DECLARE v_limit int unsigned DEFAULT LEAST(COALESCE(p_limit, 50), 100);
  DECLARE c_rooms CURSOR FOR
    WITH RECURSIVE game_and_subs AS (
      SELECT p_game_id AS id
      UNION
      SELECT g.id FROM Games g JOIN game_and_subs s ON g.parent_game_id = s.id
    )
    SELECT r.id FROM Chat_rooms r JOIN game_and_subs s ON s.id = r.game_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = TRUE;

  IF perm_effective_status(p_game_id) IS NULL
     OR NOT (perm_can_edit_game(p_user_id, p_game_id) OR perm_effective_status(p_game_id) <=> 'Finished') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF CHAR_LENGTH(v_text) < 2 OR CHAR_LENGTH(v_text) > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_search';
  END IF;
  SET v_like = CONCAT('%', REPLACE(REPLACE(REPLACE(v_text, '\\', '\\\\'), '%', '\\%'), '_', '\\_'), '%');

  -- The rooms you may read, each with your read window.
  DROP TEMPORARY TABLE IF EXISTS chat_search_rooms;
  CREATE TEMPORARY TABLE chat_search_rooms (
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
      INSERT INTO chat_search_rooms VALUES (v_room_id, v_from, v_until);
    END IF;
  END LOOP;
  CLOSE c_rooms;

  SELECT m.id, m.room_id, r.name AS room_name, m.thread_root_id, m.post_time, m.message,
         CASE WHEN m.user_id = p_user_id THEN 'me' WHEN m.user_id = 306 THEN 'cassandra' ELSE 'player' END AS sender,
         IF(CAST(COALESCE(cs.alias, cp.alias, fs.alias, fp.alias, u.name) AS BINARY) = '<!-- invis -->', NULL, COALESCE(cs.alias, cp.alias, fs.alias, fp.alias, u.name)) AS author_name,
         COALESCE(cs.color, cp.color, fs.color, fp.color, '#000000') AS author_color,
         IF(COALESCE(cs.alias, cp.alias, fs.alias, fp.alias) IS NULL AND m.user_id <> 306, b.avatar, NULL) AS avatar
    FROM chat_search_rooms w
    JOIN Chat_rooms r ON r.id = w.room_id
    JOIN Chat_messages m ON m.room_id = w.room_id
    JOIN Users u ON u.id = m.user_id
    LEFT JOIN Chat_users cs ON cs.room_id = m.room_id AND cs.seat_id = m.seat_id
    LEFT JOIN Chat_users cp ON m.seat_id IS NULL AND cp.room_id = m.room_id AND cp.user_id = m.user_id
    LEFT JOIN Chat_former_places fs ON cs.id IS NULL AND fs.room_id = m.room_id AND fs.seat_id = m.seat_id
    LEFT JOIN Chat_former_places fp ON m.seat_id IS NULL AND cp.id IS NULL AND fp.room_id = m.room_id AND fp.user_id = m.user_id
    LEFT JOIN Bio b ON b.user_id = m.user_id
   WHERE m.hidden_at IS NULL
     AND (w.reads_from IS NULL OR m.post_time >= w.reads_from)
     AND (w.reads_until IS NULL OR m.post_time <= w.reads_until)
     AND (p_before_id IS NULL OR m.id < p_before_id)
     AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
           REGEXP_REPLACE(REGEXP_REPLACE(m.message, '<br[^>]*>', ' '), '<[^>]*>', ''),
           '&nbsp;', ' '), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') LIKE v_like
   ORDER BY m.id DESC
   LIMIT v_limit;
  DROP TEMPORARY TABLE chat_search_rooms;
END
