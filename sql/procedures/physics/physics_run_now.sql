-- physics_run_now: a moderator carries out a game's active item or move
-- orders now, as the old setup page's "Process" buttons did. The schedule
-- is left as it is.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/run (inventory:
--   werewolf/configure_physics_functions.php process_items,
--   process_movement, from configure_physics.php)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_type: 'item' or
--   'movement'
-- Returns: one row: done, refused
-- Errors: game_not_found; game_canceled; not_editor; not_in_progress;
--   bad_physics_value (an unknown type)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_run_now`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_type varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator carries out a game''s active item or move orders now, as the old setup page''s "Process" buttons did. The schedule is left as it is.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_done, v_refused int DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_type IS NULL OR p_type NOT IN ('item', 'movement') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF NOT perm_effective_status(p_game_id) <=> 'In Progress' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_progress';
  END IF;
  CALL physics_process(p_game_id, p_type, v_done, v_refused);
  COMMIT;
  SELECT v_done AS done, v_refused AS refused;
END
