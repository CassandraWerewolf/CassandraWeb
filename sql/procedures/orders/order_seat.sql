-- order_seat: the seat a player gives game orders from in a game, with its
-- order settings and the game's day and phase. Refuses anyone who holds no
-- seat in it now, or a game not In Progress.
--
-- Access: none
-- Called by: order_current, order_history, order_rooms, order_set_lock,
--   order_status, order_submit, order_targets and order_view (inventory:
--   werewolf/php/game_orders.php, game_order_seat)
-- Parameters: p_user_id, p_game_id; OUT:
--   p_seat_id      the seat (order_seat_id)
--   p_day, p_phase the game's day and phase ('day' or 'night')
--   p_alive        the seat isn't dead
--   p_locked       its orders are locked for the day (Seats.ga_lock)
--   p_group        its order group, or NULL (a group sees each other's orders)
--   p_target_type  who its actions can target: none, alive, dead, all
--   p_note         its orders take a note
--   p_actions      its actions (order_actions: a JSON array)
-- Returns: nothing (the OUT parameters)
-- Errors: no_seat (you hold no seat in this game now, or it isn't In
--   Progress; a sub-thread has no seats)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_seat`(
    IN p_user_id int unsigned, IN p_game_id int unsigned,
    OUT p_seat_id int unsigned, OUT p_day int, OUT p_phase varchar(5), OUT p_alive boolean,
    OUT p_locked boolean, OUT p_group varchar(50), OUT p_target_type varchar(5),
    OUT p_note boolean, OUT p_actions longtext)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The seat a player gives game orders from in a game, with its order settings and the game''s day and phase. Refuses anyone who holds no seat in it now, or a game not In Progress.'
BEGIN
  SET p_seat_id = NULL;
  IF perm_is_current_player(p_user_id, p_game_id) AND perm_effective_status(p_game_id) <=> 'In Progress' THEN
    SET p_seat_id = order_seat_id(p_user_id, p_game_id);
  END IF;
  IF p_seat_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no_seat';
  END IF;
  SELECT g.day, g.phase, NOT COALESCE(s.death_phase IN ('Day','Night'), 0), s.ga_lock IS NOT NULL,
         NULLIF(s.ga_group, ''), s.game_action, s.ga_text = 'on', order_actions(s.ga_desc)
    INTO p_day, p_phase, p_alive, p_locked, p_group, p_target_type, p_note, p_actions
    FROM Seats s JOIN Games g ON g.id = s.game_id
   WHERE s.id = p_seat_id;
END
