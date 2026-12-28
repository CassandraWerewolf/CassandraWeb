-- physics_move_order: a player orders their seat to move through an exit,
-- or cancels their move order. A new order replaces the seat's active one.
-- The order goes to the seat's mod chat as a line from the player. When the
-- game processes moves at once (schedule 'immediate'), it is carried out
-- now.
--
-- Access: player, staff, admin
-- Called by: POST and DELETE /api/games/:id/physics/orders/move (inventory:
--   werewolf/game_action.php, the movement part)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_exit_id (NULL:
--   cancel)
-- Returns: one row: order_id (NULL after a cancel), processed (1 when
--   carried out now), outcome (what came of it; NULL when not processed)
-- Errors: game_not_found; no_seat; dead; nothing_to_cancel; bad_exit (not
--   an exit the seat is offered: see physics_me)
--
-- Orders belong to the seat (Todd, 2026-12-25), so a replacement takes them
-- over; user_id keeps who gave it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_move_order`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_exit_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player orders their seat to move through an exit, or cancels their move order. A new order replaces the seat''s active one. The order goes to the seat''s mod chat as a line from the player. When the game processes moves at once (schedule ''immediate''), it is carried out now.'
BEGIN
  DECLARE v_seat, v_loc, v_order, v_found int unsigned DEFAULT NULL;
  DECLARE v_name varchar(100) DEFAULT NULL;
  DECLARE v_outcome varchar(12) DEFAULT NULL;
  DECLARE v_processed tinyint DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT id INTO v_found FROM Games WHERE id = p_game_id FOR UPDATE;
  CALL physics_player_seat(p_user_id, p_game_id, v_seat);
  SELECT loc_id INTO v_loc FROM Seats WHERE id = v_seat FOR UPDATE;

  IF p_exit_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM Move_orders WHERE seat_id = v_seat AND game_id = p_game_id AND status = 'active') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nothing_to_cancel';
    END IF;
    UPDATE Move_orders SET status = 'canceled' WHERE seat_id = v_seat AND game_id = p_game_id AND status = 'active';
    CALL physics_order_line(p_game_id, v_seat, p_user_id, '<b>Move order canceled</b>');
  ELSE
    SELECT e.name INTO v_name
      FROM Loc_exits le JOIN Exits e ON e.id = le.exit_id
     WHERE le.loc_from_id = v_loc AND le.exit_id = p_exit_id AND e.game_id = p_game_id
       AND (e.template_id IS NULL
            OR EXISTS (SELECT 1 FROM Items k WHERE k.seat_id = v_seat AND k.template_id = e.template_id));
    IF v_name IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_exit';
    END IF;
    UPDATE Move_orders SET status = 'canceled' WHERE seat_id = v_seat AND game_id = p_game_id AND status = 'active';
    INSERT INTO Move_orders (user_id, seat_id, game_id, exit_id) VALUES (p_user_id, v_seat, p_game_id, p_exit_id);
    SET v_order = LAST_INSERT_ID();
    CALL physics_order_line(p_game_id, v_seat, p_user_id, CONCAT('<b>Move: ', physics_html(v_name), '</b>'));
    IF EXISTS (SELECT 1 FROM Physics_processing WHERE game_id = p_game_id AND type = 'movement' AND frequency = 'immediate') THEN
      CALL physics_move_apply(p_game_id, v_order, v_outcome);
      SET v_processed = 1;
    END IF;
  END IF;
  COMMIT;
  SELECT v_order AS order_id, v_processed AS processed, v_outcome AS outcome;
END
