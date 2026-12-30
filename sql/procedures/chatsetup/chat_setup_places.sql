-- chat_setup_places: every place (membership) of the game's chat rooms, for
-- the moderator's setup page.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/chat/setup (inventory: werewolf/configure_chat_functions.php
--   player_info, get_chat_room_info; rpc:list_chat_rooms)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row per place, by room, moderators first, then by name: id,
--   room_id, seat_id (a seat's place; NULL for a person's), user_id (the
--   person, or the seat's holder now), name (theirs), moderator (1: a
--   moderator's place), guest (1: a guest's place), color, alias (NULL when none or hidden), hidden,
--   lock, max_post, remaining_post, open, close (NULL: still open)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_places`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every place (membership) of the game''s chat rooms, for the moderator''s setup page.'
BEGIN
  CALL chat_setup_check(p_user_id, p_game_id);
  SELECT cu.id, cu.room_id, cu.seat_id, COALESCE(cu.user_id, p.user_id) AS user_id, u.name,
         (cu.user_id IS NOT NULL AND m.user_id IS NOT NULL) AS moderator,
         (cu.user_id IS NOT NULL AND gu.user_id IS NOT NULL) AS guest,
         cu.color,
         IF(cu.alias IS NULL OR cu.alias = '' OR CAST(cu.alias AS BINARY) = '<!-- invis -->', NULL, cu.alias) AS alias,
         (CAST(cu.alias AS BINARY) <=> '<!-- invis -->') AS hidden,
         cu.`lock`, cu.max_post, cu.remaining_post, cu.`open`, cu.`close`
    FROM Chat_rooms r
    JOIN Chat_users cu ON cu.room_id = r.id
    LEFT JOIN Players p ON p.seat_id = cu.seat_id
         AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)
    LEFT JOIN Users u ON u.id = COALESCE(cu.user_id, p.user_id)
    LEFT JOIN Moderators m ON m.game_id = r.game_id AND m.user_id = cu.user_id
    LEFT JOIN Guests gu ON gu.game_id = r.game_id AND gu.user_id = cu.user_id
   WHERE r.game_id = p_game_id
   ORDER BY r.id, moderator DESC, u.name, cu.id;
END
