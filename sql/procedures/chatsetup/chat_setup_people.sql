-- chat_setup_people: who can be put in the game's rooms: its seats (with
-- their holders now), its moderators and its guests.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/chat/setup (inventory: werewolf/configure_chat_functions.php
--   get_mod_names_by_ids, get_player_names_by_ids, display_add_dialog)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row per seat, then one per moderator, then one per guest, by
--   name: kind ('seat', 'moderator' or 'guest'), seat_id (NULL for a
--   moderator or a guest), user_id, name, alias
--   (the seat's game alias, NULL when none), dead (1: the seat has died),
--   modchat_id (the seat's mod chat room, NULL when none), profile_color
--   (Bio.chat_color, NULL when not set)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_people`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who can be put in the game''s rooms: its seats (with their holders now), its moderators and its guests.'
BEGIN
  CALL chat_setup_check(p_user_id, p_game_id);
  SELECT x.kind, x.seat_id, x.user_id, u.name, x.alias, x.dead, x.modchat_id, b.chat_color AS profile_color
    FROM (
      SELECT 'seat' AS kind, 0 AS kind_order, s.id AS seat_id, p.user_id,
             NULLIF(s.player_alias, '') AS alias, COALESCE(s.death_phase IN ('Day', 'Night'), 0) AS dead, s.modchat_id
        FROM Seats s
        JOIN Players p ON p.seat_id = s.id
             AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)
       WHERE s.game_id = p_game_id
      UNION ALL
      SELECT 'moderator', 1, NULL, m.user_id, NULL, 0, NULL
        FROM Moderators m
       WHERE m.game_id = p_game_id
      UNION ALL
      SELECT 'guest', 2, NULL, gu.user_id, NULL, 0, NULL
        FROM Guests gu
       WHERE gu.game_id = p_game_id
    ) x
    JOIN Users u ON u.id = x.user_id
    LEFT JOIN Bio b ON b.user_id = x.user_id
   ORDER BY x.kind_order, u.name, x.seat_id;
END
