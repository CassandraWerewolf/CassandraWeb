-- physics_move_apply: carry out one active move order, and record what came
-- of it (Move_orders.outcome; rebuild migration 37).
--
-- Access: none
-- Called by: physics_process (scheduled runs, "run now") and
--   physics_move_order (games that process moves at once), inside their
--   transactions with the game's row locked (inventory:
--   werewolf/configure_physics_functions.php process_movement_order,
--   travel_through_exit)
-- Parameters: p_game_id, p_order_id (an active move order of the game)
-- Returns: OUT p_outcome
-- Errors: none
--
-- The move happens only when the seat is alive, stands in a location, the
-- exit leads from there, the seat holds a key when the exit needs one (an
-- item of the exit's template), it holds nothing heavy, and it has moves left
-- (its own limit, else the game's). Then: one move used, the exit's travel
-- text to the seat's mod chat, and physics_seat_place moves it (rooms,
-- notices, sub-thread). Otherwise the seat's mod chat says why, with the old
-- wording where the old code had one (heavy, exhausted).
-- Old bugs fixed: a move was counted even when the exit didn't lead from
-- where the seat stood; keys were only checked when the form was drawn; dead
-- seats' orders were carried out.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_move_apply`(
    IN p_game_id int unsigned, IN p_order_id int unsigned, OUT p_outcome varchar(12))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Carry out one active move order, and record what came of it (Move_orders.outcome; rebuild migration 37).'
BEGIN
  DECLARE v_seat, v_exit, v_loc, v_to, v_modchat, v_key int unsigned DEFAULT NULL;
  DECLARE v_dead tinyint DEFAULT 0;
  DECLARE v_moves, v_limit int DEFAULT NULL;
  DECLARE v_travel mediumtext DEFAULT NULL;
  DECLARE v_msg varchar(200) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  SELECT o.seat_id, o.exit_id INTO v_seat, v_exit
    FROM Move_orders o WHERE o.id = p_order_id AND o.game_id = p_game_id FOR UPDATE;
  SET p_outcome = 'done';
  IF v_seat IS NULL THEN
    SET p_outcome = 'no_seat';
  ELSE
    SELECT s.loc_id, s.modchat_id, COALESCE(s.death_phase IN ('Day', 'Night'), 0), s.phys_moves,
           COALESCE(s.phys_move_limit, g.phys_move_limit)
      INTO v_loc, v_modchat, v_dead, v_moves, v_limit
      FROM Seats s JOIN Games g ON g.id = s.game_id WHERE s.id = v_seat FOR UPDATE;
    SELECT e.template_id, e.travel_text INTO v_key, v_travel FROM Exits e WHERE e.id = v_exit;
    SELECT le.loc_to_id INTO v_to FROM Loc_exits le WHERE le.exit_id = v_exit AND le.loc_from_id = v_loc;
    IF v_dead THEN
      SET p_outcome = 'dead';
    ELSEIF v_loc IS NULL THEN
      SET p_outcome = 'nowhere', v_msg = 'You can''t go that way from where you are.';
    ELSEIF v_to IS NULL THEN
      SET p_outcome = 'no_exit', v_msg = 'You can''t go that way from where you are.';
    ELSEIF v_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Items i WHERE i.seat_id = v_seat AND i.template_id = v_key) THEN
      SET p_outcome = 'no_key', v_msg = 'You need the right key to go that way.';
    ELSEIF EXISTS (SELECT 1 FROM Items i WHERE i.seat_id = v_seat AND i.mobility = 'heavy') THEN
      SET p_outcome = 'too_heavy', v_msg = 'You try to move, but you are holding too much!';
    ELSEIF v_limit IS NOT NULL AND v_moves >= v_limit THEN
      SET p_outcome = 'exhausted', v_msg = 'You are too exhausted to travel any further for now.';
    END IF;
  END IF;

  UPDATE Move_orders SET status = 'processed', outcome = p_outcome WHERE id = p_order_id;
  IF p_outcome = 'done' THEN
    UPDATE Seats SET phys_moves = phys_moves + 1 WHERE id = v_seat;
    CALL physics_notice(p_game_id, v_modchat, v_travel);
    CALL physics_seat_place(p_game_id, v_seat, v_to);
  ELSEIF v_msg IS NOT NULL THEN
    CALL physics_notice(p_game_id, v_modchat, v_msg);
  END IF;
END
