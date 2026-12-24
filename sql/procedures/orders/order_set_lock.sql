-- order_set_lock: lock your game orders for the day, or unlock them.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/orders/lock (phase 5; inventory:
--   werewolf/php/game_orders.php, game_order_set_lock)
-- Parameters: p_user_id, p_game_id; p_lock: 1 to lock, 0 to unlock
-- Returns: one row: locked
-- Errors: no_seat (as order_view); dead (only a living player can lock)
--
-- The lock is the seat's (Seats.ga_lock). Anyone holding the seat can unlock,
-- as before.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_set_lock`(IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_lock boolean)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
  IF p_lock AND NOT v_alive THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'dead';
  END IF;
  UPDATE Seats SET ga_lock = IF(p_lock, 1, NULL) WHERE id = v_seat;
  SELECT p_lock IS TRUE AS locked;
END
