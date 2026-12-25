-- order_current: your game orders that count today (your seat's, and in a
-- group your group's).
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders (server/src/api/routes/orders.ts; inventory:
--   werewolf/php/game_orders.php, game_order_current;
--   werewolf/game_chat_functions.php, game_order_sumary)
-- Parameters: p_user_id, p_game_id
-- Returns: one row per action with an order today, the latest first:
--   id, player (who typed it), mine (from your seat), action, target (a
--   name, "Day kill victim", or NULL), daykill, note (cleaned HTML; '' for
--   none), at
-- Errors: no_seat (as order_view)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_current`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Your game orders that count today (your seat''s, and in a group your group''s).'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
  CALL order_current_fill(p_game_id, v_seat, v_group, v_day);
  SELECT c.id, u.name AS player, c.seat_id = v_seat AS mine, c.`desc` AS action,
         IF(c.target_daykill, 'Day kill victim', t.name) AS target, c.target_daykill AS daykill,
         c.user_text AS note, c.last_updated AS at
    FROM order_current_list c
    JOIN Users u ON u.id = c.user_id
    LEFT JOIN Users t ON t.id = c.target_id
   ORDER BY c.last_updated DESC, c.id DESC;
  DROP TEMPORARY TABLE order_current_list;
END
