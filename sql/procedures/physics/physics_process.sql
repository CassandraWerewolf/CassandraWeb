-- physics_process: carry out a game's active item or move orders, oldest
-- first, until none is left.
--
-- Access: none
-- Called by: physics_run (the jobs service's scheduled runs) and
--   physics_run_now (a moderator's "run now"), inside their transactions
--   with the game's row locked (inventory: werewolf/process_physics.php,
--   werewolf/configure_physics_functions.php process_items,
--   process_movement)
-- Parameters: p_game_id; p_type: 'item' or 'movement'
-- Returns: OUT p_done (orders carried out), OUT p_refused (orders that
--   could not be: their outcome says why)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_process`(
    IN p_game_id int unsigned, IN p_type varchar(10), OUT p_done int, OUT p_refused int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Carry out a game''s active item or move orders, oldest first, until none is left.'
BEGIN
  DECLARE v_order int unsigned DEFAULT NULL;
  DECLARE v_outcome varchar(12);
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_order = NULL;
  SET p_done = 0, p_refused = 0;
  orders: LOOP
    SET v_order = NULL;
    IF p_type = 'item' THEN
      SELECT id INTO v_order FROM Item_orders WHERE game_id = p_game_id AND status = 'active' ORDER BY id LIMIT 1;
    ELSE
      SELECT id INTO v_order FROM Move_orders WHERE game_id = p_game_id AND status = 'active' ORDER BY id LIMIT 1;
    END IF;
    IF v_order IS NULL THEN
      LEAVE orders;
    END IF;
    IF p_type = 'item' THEN
      CALL physics_item_apply(p_game_id, v_order, v_outcome);
    ELSE
      CALL physics_move_apply(p_game_id, v_order, v_outcome);
    END IF;
    IF v_outcome = 'done' THEN
      SET p_done = p_done + 1;
    ELSE
      SET p_refused = p_refused + 1;
    END IF;
  END LOOP;
END
