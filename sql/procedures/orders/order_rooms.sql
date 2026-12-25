-- order_rooms: the chat rooms your game orders in a game can be posted to.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders (server/src/api/routes/orders.ts)
--   (inventory: werewolf/php/game_orders.php, game_order_rooms)
-- Parameters: p_user_id, p_game_id
-- Returns: one row per room, by name: room_id, name, default_on (ticked at
--   first: "Mod chat -" rooms)
-- Errors: no_seat (as order_view)
--
-- The game's own rooms where you could post now (chat_post_refusal: a
-- member, the room and your place unlocked). New (Todd, 2026-12-24): your
-- read window must still be open too; the old list checked only the locks.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_rooms`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The chat rooms your game orders in a game can be posted to.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
  SELECT r.id AS room_id, r.name, r.name LIKE '%Mod chat -%' AS default_on
    FROM Chat_rooms r
   WHERE r.game_id = p_game_id AND chat_post_refusal(p_user_id, r.id) IS NULL
   ORDER BY r.name, r.id;
END
