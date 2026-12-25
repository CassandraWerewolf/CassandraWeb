-- chat_add_mentions: record the members a message mentions, and add them to
-- its thread.
--
-- Access: none
-- Called by: chat_post, chat_edit (inside their transactions)
-- Parameters: p_message_id, p_room_id; p_place_id: the poster's place (never
--   mentioned); p_thread_root_id: the message's thread (NULL: the main flow);
--   p_mentions: a JSON array of display names (NULL: none)
-- Returns: nothing
-- Errors: none
--
-- Each name matches only the room's visible members with exactly that name
-- (Todd, 2026-12-23): hidden members and members who left never; two who look
-- the same are both mentioned; unknown names are left out. A seat's place
-- records the seat, so its holder now gets it. A mention already recorded
-- stays (an edit adds mentions, never removes them: Todd, 2026-12-24). In a
-- thread, each person mentioned (a seat's holder now) joins it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_add_mentions`(
    IN p_message_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned,
    IN p_thread_root_id int unsigned, IN p_mentions longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Record the members a message mentions, and add them to its thread.'
body: BEGIN
  IF p_mentions IS NULL THEN
    LEAVE body;
  END IF;
  INSERT IGNORE INTO Chat_mentions (message_id, seat_id, user_id)
  SELECT DISTINCT p_message_id, cu.seat_id, cu.user_id
    FROM JSON_TABLE(p_mentions, '$[*]' COLUMNS (name varchar(100) PATH '$')) j
    JOIN Chat_users cu ON cu.room_id = p_room_id
    LEFT JOIN Players h ON h.seat_id = cu.seat_id
          AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
    JOIN Users u ON u.id = COALESCE(cu.user_id, h.user_id)
   WHERE CAST(COALESCE(cu.alias, u.name) AS BINARY) = CAST(j.name AS BINARY)
     AND NOT (CAST(COALESCE(cu.alias, u.name) AS BINARY) <=> '<!-- invis -->')
     AND NOT (cu.`lock` <> 'Off' AND cu.close IS NOT NULL)
     AND NOT (cu.id <=> p_place_id);
  IF p_thread_root_id IS NOT NULL THEN
    INSERT IGNORE INTO Chat_thread_reads (user_id, root_id, room_id)
    SELECT DISTINCT COALESCE(mn.user_id, h.user_id), p_thread_root_id, p_room_id
      FROM Chat_mentions mn
      LEFT JOIN Players h ON h.seat_id = mn.seat_id
            AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
     WHERE mn.message_id = p_message_id AND COALESCE(mn.user_id, h.user_id) <> 306;
  END IF;
END body
