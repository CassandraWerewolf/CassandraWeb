-- chat_rooms_view: chat rooms as the logged-in user sees them: one room, or
-- the chat list.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms and GET /api/chat/rooms/:id (phase 5)
--   (inventory: werewolf/api/chat_rooms.php, werewolf/api/_chat.php
--   chat_listed_rooms and chat_post_limit)
-- Parameters: p_user_id; p_room_id: one room, or NULL for the chat list
-- Returns: one row per room (the list: by game id, then room name):
--   room_id, game_id, game_title, room_name
--   member               1 when you have a place in the room
--   reads_from           your read window's open time; NULL: you read the
--   reads_until          whole room. reads_until NULL with reads_from set:
--                        your window hasn't closed
--   my_alias             your alias in the room; NULL under your own name or
--                        hidden
--   hidden               1 when you're a hidden member (alias "<!-- invis -->")
--   masked               1 when someone in the room posts under an alias
--   cannot_post_reason   NULL, or chat_post_refusal's code
--   post_limit_scope     'room' (the room's limit), 'you' (yours) or NULL (none)
--   post_limit_max, post_limit_remaining (never below 0)
-- Errors: not_allowed (one room: it doesn't exist, or you may not read it;
--   the same answer for both)
--
-- The chat list: rooms you have a place in, plus every room of a game you
-- moderate, in games In Progress (and sub-threads whose main game is), each
-- one you may read (chat_read_window's rule). Unread counts and the last
-- message come with the read pointers (step 4.5c-2).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_rooms_view`(IN p_user_id int unsigned, IN p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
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

  SELECT r.id AS room_id, r.game_id, g.title AS game_title, r.name AS room_name,
         cu.user_id IS NOT NULL AS member,
         IF(cu.user_id IS NOT NULL AND NOT (perm_effective_status(r.game_id) <=> 'Finished'), cu.open, NULL) AS reads_from,
         IF(cu.user_id IS NOT NULL AND NOT (perm_effective_status(r.game_id) <=> 'Finished'), cu.close, NULL) AS reads_until,
         IF(cu.alias IS NULL OR CAST(cu.alias AS BINARY) IN ('', '<!-- invis -->'), NULL, cu.alias) AS my_alias,
         CAST(cu.alias AS BINARY) <=> '<!-- invis -->' AS hidden,
         EXISTS (SELECT 1 FROM Chat_users a
                  WHERE a.room_id = r.id AND COALESCE(a.alias, '') NOT IN ('', '<!-- invis -->')) AS masked,
         chat_post_refusal(p_user_id, r.id) AS cannot_post_reason,
         CASE WHEN r.max_post IS NOT NULL THEN 'room' WHEN cu.max_post IS NOT NULL THEN 'you' END AS post_limit_scope,
         COALESCE(r.max_post, cu.max_post) AS post_limit_max,
         CASE WHEN r.max_post IS NOT NULL THEN GREATEST(0, COALESCE(r.remaining_post, 0))
              WHEN cu.max_post IS NOT NULL THEN GREATEST(0, COALESCE(cu.remaining_post, 0)) END AS post_limit_remaining
    FROM Chat_rooms r
    JOIN Games g ON g.id = r.game_id
    LEFT JOIN Games parent ON parent.id = g.parent_game_id
    LEFT JOIN Chat_users cu ON cu.room_id = r.id AND cu.user_id = p_user_id
   WHERE (r.id = p_room_id)
      OR (p_room_id IS NULL
          AND (cu.user_id IS NOT NULL
               OR EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = r.game_id AND m.user_id = p_user_id))
          AND (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress'))
          AND perm_can_use_game_chat(p_user_id, r.game_id)
          AND perm_can_read_chat_room(p_user_id, r.id))
   ORDER BY r.game_id, r.name, r.id;
END
