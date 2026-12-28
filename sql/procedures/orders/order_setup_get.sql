-- order_setup_get: the game order setup of every seat in a game, for its
-- editors (the Game Order Assistant, and who has locked).
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders/setup (server/src/api/routes/orders.ts; inventory:
--   werewolf/game_order_assistant.php display_goa;
--   werewolf/game_chat_functions.php locked_list)
-- Parameters: p_user_id, p_game_id
-- Returns: one row per seat, by the name of who holds it now: seat_id,
--   player, alive, actions (the comma-separated text as stored; plain text,
--   show it as text), target_type, note_allowed, group_name, locked
-- Errors: not_allowed (you aren't an editor of the game)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_setup_get`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game order setup of every seat in a game, for its editors (the Game Order Assistant, and who has locked).'
BEGIN
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT s.id AS seat_id, u.name AS player, NOT COALESCE(s.death_phase IN ('Day','Night'), 0) AS alive,
         COALESCE(s.ga_desc, '') AS actions, s.game_action AS target_type, s.ga_text = 'on' AS note_allowed,
         NULLIF(s.ga_group, '') AS group_name, s.ga_lock IS NOT NULL AS locked
    FROM Seats s
    JOIN Players p ON p.seat_id = s.id
     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
    JOIN Users u ON u.id = p.user_id
   WHERE s.game_id = p_game_id
   ORDER BY u.name, s.id;
END
