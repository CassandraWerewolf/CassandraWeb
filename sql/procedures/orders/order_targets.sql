-- order_targets: who your game orders in a game can target.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders (server/src/api/routes/orders.ts; inventory:
--   werewolf/php/game_orders.php, game_order_targets)
-- Parameters: p_user_id, p_game_id
-- Returns: one row per target, in the form's order: target_id (NULL for the
--   day kill victim), daykill, name, status ('Living', 'Dead' or 'Day kill')
-- Errors: no_seat (as order_view)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_targets`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who your game orders in a game can target.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
  CALL order_targets_fill(p_game_id, v_type, v_phase);
  SELECT target_id, daykill, name, status FROM order_targets_list ORDER BY sort;
  DROP TEMPORARY TABLE order_targets_list;
END
