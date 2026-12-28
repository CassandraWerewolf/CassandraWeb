-- physics_player_seat: the seat a player gives physics orders from, with the
-- checks every player order starts with: the game (a sub-thread: its main
-- game) is In Progress, the person holds a seat in it now, and that seat is
-- alive. A person with a dead seat and a living one acts for the living one
-- (order_seat_id, as game orders and chat).
--
-- Access: none
-- Called by: physics_me, physics_move_order, physics_item_orders
--   (inventory: werewolf/game_action.php's opening checks)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: OUT p_seat_id
-- Errors: game_not_found; no_seat (not In Progress, or no seat in it); dead
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_player_seat`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, OUT p_seat_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The seat a player gives physics orders from, with the checks every player order starts with: the game (a sub-thread: its main game) is In Progress, the person holds a seat in it now, and that seat is alive. A person with a dead seat and a living one acts for the living one (order_seat_id, as game orders and chat).'
BEGIN
  SET p_seat_id = NULL;
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF perm_is_current_player(p_user_id, p_game_id) AND perm_effective_status(p_game_id) <=> 'In Progress' THEN
    SET p_seat_id = order_seat_id(p_user_id, p_game_id);
  END IF;
  IF p_seat_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no_seat';
  END IF;
  IF EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND death_phase IN ('Day', 'Night')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'dead';
  END IF;
END
