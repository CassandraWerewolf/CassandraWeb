-- chat_messages: a chat room's messages that the logged-in user may read,
-- oldest first.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms/:id/messages, the live stream (phase 5,
--   step 4.7) (inventory: werewolf/php/chat_rules.php chat_window_messages,
--   werewolf/api/_chat.php chat_api_message, werewolf/api/chat_messages.php)
-- Parameters: p_user_id, p_room_id; p_after_id: only messages with a higher
--   id (NULL or 0: from the first); p_before_id: only messages with a lower
--   id (NULL: no bound); p_limit: the newest p_limit of them (NULL: all)
-- Returns: one row per message, by id:
--   id, post_time, message (stored as cleaned HTML)
--   sender         'me' (you typed it), 'cassandra' (her notices) or 'player'
--   author_name    the alias of the place it was posted from (the seat's
--                  place for a line from a seat, else the author's own), else
--                  the name of the person who typed it (Todd, 2026-12-23: a
--                  replacement's lines show the replacement's name, the earlier
--                  player's lines theirs); NULL for a hidden place
--   author_color   that place's colour ('#000000' when there is none, as for
--                  Cassandra)
--   avatar         the author's BGG avatar file (Bio.avatar), only when they
--                  post under their own name and aren't Cassandra: never under
--                  an alias or hidden, where a picture would show who it is
-- Errors: not_allowed (no such room, or you may not read it)
--
-- Only messages inside your read window (chat_read_window): a member reads
-- from their open time to their close time (or now), both seconds included;
-- a moderator who isn't a member, and anyone once the game is Finished,
-- reads the whole room. No user ids leave the database.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_messages`(
    IN p_user_id int unsigned, IN p_room_id int unsigned,
    IN p_after_id int unsigned, IN p_before_id int unsigned, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_limit bigint unsigned DEFAULT COALESCE(p_limit, 18446744073709551615);

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  SELECT t.id, t.post_time, t.message, t.sender, t.author_name, t.author_color, t.avatar
    FROM (SELECT m.id, m.post_time, m.message,
                 CASE WHEN m.user_id = p_user_id THEN 'me' WHEN m.user_id = 306 THEN 'cassandra' ELSE 'player' END AS sender,
                 IF(CAST(COALESCE(cs.alias, cp.alias, u.name) AS BINARY) = '<!-- invis -->', NULL, COALESCE(cs.alias, cp.alias, u.name)) AS author_name,
                 COALESCE(cs.color, cp.color, '#000000') AS author_color,
                 IF(COALESCE(cs.alias, cp.alias) IS NULL AND m.user_id <> 306, b.avatar, NULL) AS avatar
            FROM Chat_messages m
            JOIN Users u ON u.id = m.user_id
            LEFT JOIN Chat_users cs ON cs.room_id = m.room_id AND cs.seat_id = m.seat_id
            LEFT JOIN Chat_users cp ON m.seat_id IS NULL AND cp.room_id = m.room_id AND cp.user_id = m.user_id
            LEFT JOIN Bio b ON b.user_id = m.user_id
           WHERE m.room_id = p_room_id
             AND m.id > COALESCE(p_after_id, 0)
             AND (p_before_id IS NULL OR m.id < p_before_id)
             AND (v_from IS NULL OR m.post_time >= v_from)
             AND (v_until IS NULL OR m.post_time <= v_until)
           ORDER BY m.id DESC
           LIMIT v_limit) t
   ORDER BY t.id;
END
