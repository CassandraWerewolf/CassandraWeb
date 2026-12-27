-- order_seat_id: the seat a person gives game orders from: one they hold now
-- in the game (no later holder), the living one first, then the lowest id.
--
-- Access: none
-- Called by: live_order_for, order_seat and physics_player_seat
-- Parameters: p_user_id, p_game_id
-- Returns: the seat's id, or NULL when they hold none
-- Errors: none
--
-- A dead player may hold a second seat of the same game (Todd, 2026-12-24):
-- orders come from the living one, as chat lines do (chat_place_id). Dead:
-- death_phase Day or Night, everywhere in the order rules (the old code used
-- death_day for who may order and death_phase for targets; they disagree
-- only on 15 seats of Finished games).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `order_seat_id`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS int unsigned
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The seat a person gives game orders from: one they hold now in the game (no later holder), the living one first, then the lowest id.'
BEGIN
  DECLARE v_seat int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_seat = NULL;
  SELECT s.id INTO v_seat
    FROM Players p
    JOIN Seats s ON s.id = p.seat_id
   WHERE p.user_id = p_user_id AND p.game_id = p_game_id
     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
   ORDER BY COALESCE(s.death_phase IN ('Day','Night'), 0), s.id
   LIMIT 1;
  RETURN v_seat;
END
