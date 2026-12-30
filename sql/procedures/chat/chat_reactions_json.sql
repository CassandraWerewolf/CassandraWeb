-- chat_reactions_json: a message's reactions as a reader sees them.
--
-- Access: none
-- Called by: chat_message_rows, chat_react
-- Parameters: p_user_id (the reader), p_message_id
-- Returns: a JSON array, oldest emoji first, or NULL (no reactions):
--   [{"emoji": "👍", "count": 2, "names": ["Wolf 1", "Bob"], "mine": 1}, ...]
--   names   the name the room shows for each reactor, oldest first: the alias
--           of the place they reacted from, else the name of whoever reacted
--           (as for messages, a removed place's kept alias included)
--   mine    1 when you reacted with it
-- Errors: none
--
-- Reactions in the same second are ordered by name (emoji: by emoji), never
-- by user id, which would hint at who is behind an alias (as chat_members).
-- Hidden members can't react (chat_react); a hidden place's reaction, should
-- one exist, is left out entirely, so a count can't show that someone hidden
-- is in the room.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `chat_reactions_json`(p_user_id int unsigned, p_message_id int unsigned)
  RETURNS longtext
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A message''s reactions as a reader sees them.'
BEGIN
  RETURN (
  SELECT JSON_ARRAYAGG(JSON_OBJECT('emoji', g.emoji, 'count', g.n, 'names', JSON_EXTRACT(g.names, '$'), 'mine', g.mine)
                       ORDER BY g.first_at, g.emoji)
    FROM (SELECT x.emoji, COUNT(*) AS n,
                 JSON_ARRAYAGG(x.name ORDER BY x.created_at, x.name) AS names,
                 MAX(x.user_id = p_user_id) AS mine,
                 MIN(x.created_at) AS first_at
            FROM (SELECT r.emoji, r.created_at, r.user_id, COALESCE(cs.alias, cp.alias, fs.alias, fp.alias, u.name) AS name
                    FROM Chat_reactions r
                    JOIN Chat_messages m ON m.id = r.message_id
                    JOIN Users u ON u.id = r.user_id
                    LEFT JOIN Chat_users cs ON cs.room_id = m.room_id AND cs.seat_id = r.seat_id
                    LEFT JOIN Chat_users cp ON r.seat_id IS NULL AND cp.room_id = m.room_id AND cp.user_id = r.user_id
                    LEFT JOIN Chat_former_places fs ON cs.id IS NULL AND fs.room_id = m.room_id AND fs.seat_id = r.seat_id
                    LEFT JOIN Chat_former_places fp ON r.seat_id IS NULL AND cp.id IS NULL AND fp.room_id = m.room_id AND fp.user_id = r.user_id
                   WHERE r.message_id = p_message_id) x
           WHERE NOT (CAST(x.name AS BINARY) <=> '<!-- invis -->')
           GROUP BY x.emoji) g);
END
