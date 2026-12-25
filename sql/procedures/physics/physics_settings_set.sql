-- physics_settings_set: a game's physics settings.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/physics/settings (inventory:
--   werewolf/configure_physics_functions.php submit_phys_settings)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_move_limit:
--   moves a seat may make until moves reset; p_item_limit: the most items a
--   seat may hold at once (both NULL: no limit; 0-255); p_reset_moves:
--   'none', 'dawn' or 'dusk'
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   bad_physics_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_settings_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned,
    IN p_move_limit int, IN p_item_limit int, IN p_reset_moves varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s physics settings.'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_move_limit NOT BETWEEN 0 AND 255 OR p_item_limit NOT BETWEEN 0 AND 255
     OR p_reset_moves IS NULL OR p_reset_moves NOT IN ('none', 'dawn', 'dusk') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  UPDATE Games SET phys_move_limit = p_move_limit, phys_item_limit = p_item_limit, phys_reset_moves = p_reset_moves
   WHERE id = p_game_id;
  COMMIT;
END
