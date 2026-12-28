-- chat_rooms_view: chat rooms as the logged-in user sees them: one room, or
-- the chat list.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms and GET /api/chat/rooms/:room (server/src/api/routes/chat.ts)
--   (inventory: werewolf/api/chat_rooms.php, werewolf/api/_chat.php
--   chat_listed_rooms and chat_post_limit)
-- Parameters: p_user_id; p_room_id: one room, or NULL for the chat list
-- Returns: one row per room (the list: by game id, then room name):
--   room_id, game_id, game_title, room_name
--   member               1 when you have a place in the room (your own, or
--                        the place of a seat you hold)
--   reads_from           your read window's open time; NULL: you read the
--   reads_until          whole room. reads_until NULL with reads_from set:
--                        your window hasn't closed
--   my_alias             your place's alias in the room; NULL under your own name or
--                        hidden
--   hidden               1 when you're a hidden member (alias "<!-- invis -->")
--   masked               1 when someone in the room posts under an alias
--   cannot_post_reason   NULL, or chat_post_refusal's code
--   post_limit_scope     'room' (the room's limit), 'you' (yours) or NULL (none)
--   post_limit_max, post_limit_remaining (never below 0)
--   last_read_id         your read pointer (the newest main-flow message you've
--                        read); NULL when you have no place in the room or
--                        haven't read any
--   unread_count         main-flow messages after it, inside your read window
--                        (thread replies don't count here); NULL with no place
--   thread_unread_count  replies you haven't read in the threads you're in;
--                        NULL with no place
--   last_message_id, last_message_at  the newest main-flow message you may
--                        read; NULL when there is none
-- Errors: not_allowed (one room: it doesn't exist, or you may not read it;
--   the same answer for both)
--
-- The chat list: rooms you have a place in, plus every room of a game you
-- moderate, in games In Progress (and sub-threads whose main game is), each
-- one you may read (chat_read_window's rule). Your place in each room is
-- worked out once per room into a temporary table: chat_place_id inside the
-- join would run for every row of Chat_users (it reads tables, so MariaDB
-- can't use it as a key).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_rooms_view`(IN p_user_id int unsigned, IN p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Chat rooms as the logged-in user sees them: one room, or the chat list.'
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;

  IF p_room_id IS NOT NULL THEN
    CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
    IF NOT v_readable THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
    END IF;
  END IF;

  -- The rooms to show (one, or the running games' rooms), each with your
  -- place in it, worked out once per room.
  DROP TEMPORARY TABLE IF EXISTS chat_rooms_view_places;
  CREATE TEMPORARY TABLE chat_rooms_view_places (
    room_id int unsigned NOT NULL PRIMARY KEY,
    place_id int unsigned NULL
  ) ENGINE=MEMORY;
  IF p_room_id IS NOT NULL THEN
    INSERT INTO chat_rooms_view_places VALUES (p_room_id, chat_place_id(p_user_id, p_room_id));
  ELSE
    INSERT INTO chat_rooms_view_places
    SELECT r.id, chat_place_id(p_user_id, r.id)
      FROM Games g
      LEFT JOIN Games parent ON parent.id = g.parent_game_id
      JOIN Chat_rooms r ON r.game_id = g.id
     WHERE g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress');
  END IF;

  SELECT v.room_id, v.game_id, v.game_title, v.room_name, v.member, v.reads_from, v.reads_until,
         v.my_alias, v.hidden, v.masked, v.cannot_post_reason,
         v.post_limit_scope, v.post_limit_max, v.post_limit_remaining,
         v.last_read_id,
         IF(v.member, (SELECT COUNT(*) FROM Chat_messages m
                        WHERE m.room_id = v.room_id AND m.thread_root_id IS NULL
                          AND m.id > COALESCE(v.last_read_id, 0)
                          AND (v.reads_from IS NULL OR m.post_time >= v.reads_from)
                          AND m.post_time <= COALESCE(v.reads_until, IF(v.reads_from IS NULL, CAST('9999-12-31 23:59:59' AS DATETIME), NOW()))), NULL) AS unread_count,
         IF(v.member, (SELECT COUNT(*) FROM Chat_thread_reads tr
                         JOIN Chat_messages m ON m.thread_root_id = tr.root_id AND m.room_id = tr.room_id
                        WHERE tr.user_id = p_user_id AND tr.room_id = v.room_id
                          AND m.id > COALESCE(tr.last_read_id, 0)
                          AND (v.reads_from IS NULL OR m.post_time >= v.reads_from)
                          AND m.post_time <= COALESCE(v.reads_until, IF(v.reads_from IS NULL, CAST('9999-12-31 23:59:59' AS DATETIME), NOW()))), NULL) AS thread_unread_count,
         lm.id AS last_message_id, lm.post_time AS last_message_at
    FROM (
      SELECT r.id AS room_id, r.game_id, g.title AS game_title, r.name AS room_name,
             cu.id IS NOT NULL AS member,
             IF(cu.id IS NOT NULL AND NOT (perm_effective_status(r.game_id) <=> 'Finished'), cu.open, NULL) AS reads_from,
             IF(cu.id IS NOT NULL AND NOT (perm_effective_status(r.game_id) <=> 'Finished'), cu.close, NULL) AS reads_until,
             IF(cu.alias IS NULL OR CAST(cu.alias AS BINARY) IN ('', '<!-- invis -->'), NULL, cu.alias) AS my_alias,
             CAST(cu.alias AS BINARY) <=> '<!-- invis -->' AS hidden,
             EXISTS (SELECT 1 FROM Chat_users a
                      WHERE a.room_id = r.id AND COALESCE(a.alias, '') NOT IN ('', '<!-- invis -->')) AS masked,
             chat_post_refusal(p_user_id, r.id) AS cannot_post_reason,
             CASE WHEN r.max_post IS NOT NULL THEN 'room' WHEN cu.max_post IS NOT NULL THEN 'you' END AS post_limit_scope,
             COALESCE(r.max_post, cu.max_post) AS post_limit_max,
             CASE WHEN r.max_post IS NOT NULL THEN GREATEST(0, COALESCE(r.remaining_post, 0))
                  WHEN cu.max_post IS NOT NULL THEN GREATEST(0, COALESCE(cu.remaining_post, 0)) END AS post_limit_remaining,
             IF(cu.id IS NULL, NULL,
                (SELECT rd.last_read_id FROM Chat_reads rd WHERE rd.user_id = p_user_id AND rd.room_id = r.id)) AS last_read_id
        FROM chat_rooms_view_places pl
        JOIN Chat_rooms r ON r.id = pl.room_id
        JOIN Games g ON g.id = r.game_id
        LEFT JOIN Games parent ON parent.id = g.parent_game_id
        LEFT JOIN Chat_users cu ON cu.id = pl.place_id
       WHERE (r.id = p_room_id)
          OR (p_room_id IS NULL
              AND (cu.id IS NOT NULL
                   OR EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = r.game_id AND m.user_id = p_user_id))
              AND (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress'))
              AND perm_can_use_game_chat(p_user_id, r.game_id)
              AND perm_can_read_chat_room(p_user_id, r.id))
    ) v
    LEFT JOIN Chat_messages lm ON lm.id = (
      SELECT m.id FROM Chat_messages m
       WHERE m.room_id = v.room_id AND m.thread_root_id IS NULL
         AND (v.reads_from IS NULL OR m.post_time >= v.reads_from)
         AND m.post_time <= COALESCE(v.reads_until, IF(v.reads_from IS NULL, CAST('9999-12-31 23:59:59' AS DATETIME), NOW()))
       ORDER BY m.id DESC LIMIT 1)
   ORDER BY v.game_id, v.room_name, v.room_id;
  DROP TEMPORARY TABLE chat_rooms_view_places;
END
