-- chat_message_rows: the message rows of a room's main flow or of one thread,
-- as a reader sees them. The callers check who may read and work out the
-- reader's window first.
--
-- Access: none
-- Called by: chat_messages (the main flow), chat_thread_messages (a thread)
-- Parameters: p_user_id (the reader), p_room_id; p_root_id: NULL for the
--   main flow, else the thread's first message (returned first, then its
--   replies); p_from, p_until: the reader's window (chat_read_window; NULL:
--   no bound); p_after_id, p_before_id, p_limit: as chat_messages
-- Returns: one row per message, by id:
--   id, post_time, message (stored as cleaned HTML)
--   sender, author_name, author_color, avatar   as chat_messages describes
--   reply_to_id        the message this one quotes, or NULL
--   reply_to_available 1 when you may read the quoted message (inside your
--                      window and not hidden); then:
--   reply_to_author, reply_to_message   its author's name (as above) and text
--   reply_count        main flow only: replies in its thread inside your
--                      window (0 for none; NULL for a thread reply)
--   last_reply_at      the newest of them
--   reactions          chat_reactions_json
--   mentions_me        1 when it mentions you: your own place, or a seat you
--                      hold now (Chat_mentions)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_message_rows`(
    IN p_user_id int unsigned, IN p_room_id int unsigned, IN p_root_id int unsigned,
    IN p_from datetime, IN p_until datetime,
    IN p_after_id int unsigned, IN p_before_id int unsigned, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_limit bigint unsigned DEFAULT COALESCE(p_limit, 18446744073709551615);

  SELECT t.id, t.post_time, t.message, t.sender, t.author_name, t.author_color, t.avatar,
         t.reply_to_id, t.reply_to_available,
         IF(t.reply_to_available, t.reply_to_author, NULL) AS reply_to_author,
         IF(t.reply_to_available, t.reply_to_message, NULL) AS reply_to_message,
         t.reply_count, t.last_reply_at,
         IF(EXISTS (SELECT 1 FROM Chat_reactions rx WHERE rx.message_id = t.id), chat_reactions_json(p_user_id, t.id), NULL) AS reactions,
         t.mentions_me
    FROM (SELECT m.id, m.post_time, m.message,
                 CASE WHEN m.user_id = p_user_id THEN 'me' WHEN m.user_id = 306 THEN 'cassandra' ELSE 'player' END AS sender,
                 IF(CAST(COALESCE(cs.alias, cp.alias, u.name) AS BINARY) = '<!-- invis -->', NULL, COALESCE(cs.alias, cp.alias, u.name)) AS author_name,
                 COALESCE(cs.color, cp.color, '#000000') AS author_color,
                 IF(COALESCE(cs.alias, cp.alias) IS NULL AND m.user_id <> 306, b.avatar, NULL) AS avatar,
                 m.reply_to_id,
                 (q.id IS NOT NULL AND q.hidden_at IS NULL
                  AND (p_from IS NULL OR q.post_time >= p_from)
                  AND (p_until IS NULL OR q.post_time <= p_until)) AS reply_to_available,
                 IF(CAST(COALESCE(qs.alias, qp.alias, qu.name) AS BINARY) = '<!-- invis -->', NULL, COALESCE(qs.alias, qp.alias, qu.name)) AS reply_to_author,
                 q.message AS reply_to_message,
                 IF(m.thread_root_id IS NULL, COALESCE(rc.n, 0), NULL) AS reply_count,
                 IF(m.thread_root_id IS NULL, rc.last_at, NULL) AS last_reply_at,
                 EXISTS (SELECT 1 FROM Chat_mentions mn
                          WHERE mn.message_id = m.id
                            AND (mn.user_id = p_user_id
                                 OR EXISTS (SELECT 1 FROM Players h
                                             WHERE h.seat_id = mn.seat_id AND h.user_id = p_user_id
                                               AND NOT EXISTS (SELECT 1 FROM Players later
                                                                WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)))) AS mentions_me
            FROM Chat_messages m
            JOIN Users u ON u.id = m.user_id
            LEFT JOIN Chat_users cs ON cs.room_id = m.room_id AND cs.seat_id = m.seat_id
            LEFT JOIN Chat_users cp ON m.seat_id IS NULL AND cp.room_id = m.room_id AND cp.user_id = m.user_id
            LEFT JOIN Bio b ON b.user_id = m.user_id
            LEFT JOIN Chat_messages q ON q.id = m.reply_to_id
            LEFT JOIN Users qu ON qu.id = q.user_id
            LEFT JOIN Chat_users qs ON qs.room_id = q.room_id AND qs.seat_id = q.seat_id
            LEFT JOIN Chat_users qp ON q.seat_id IS NULL AND qp.room_id = q.room_id AND qp.user_id = q.user_id
            -- Every thread's replies counted in one pass over the room: a count
            -- per message read the whole room again for each one (the room's
            -- date index looked cheaper on average), minutes for a big room.
            LEFT JOIN (SELECT rp.thread_root_id AS root_id, COUNT(*) AS n, MAX(rp.post_time) AS last_at
                         FROM Chat_messages rp
                        WHERE rp.room_id = p_room_id AND rp.thread_root_id IS NOT NULL
                          AND (p_root_id IS NULL OR rp.thread_root_id = p_root_id)
                          AND (p_from IS NULL OR rp.post_time >= p_from)
                          AND (p_until IS NULL OR rp.post_time <= p_until)
                        GROUP BY rp.thread_root_id) rc ON rc.root_id = m.id
           WHERE m.room_id = p_room_id
             AND (m.thread_root_id <=> p_root_id OR m.id <=> p_root_id)
             AND m.id > COALESCE(p_after_id, 0)
             AND (p_before_id IS NULL OR m.id < p_before_id)
             AND (p_from IS NULL OR m.post_time >= p_from)
             AND (p_until IS NULL OR m.post_time <= p_until)
           ORDER BY m.id DESC
           LIMIT v_limit) t
   ORDER BY t.id;
END
