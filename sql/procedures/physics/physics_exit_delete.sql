-- physics_exit_delete: delete an exit and its links.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/physics/exits/:exit (inventory:
--   werewolf/configure_physics_functions.php delete_exit)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_exit_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   exit_not_found; exit_has_orders (players' move orders name it: the
--   database keeps them)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_exit_delete`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_exit_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Delete an exit and its links.'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  IF NOT EXISTS (SELECT 1 FROM Exits WHERE id = p_exit_id AND game_id = p_game_id FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'exit_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM Move_orders WHERE exit_id = p_exit_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'exit_has_orders';
  END IF;
  DELETE FROM Loc_exits WHERE exit_id = p_exit_id;
  DELETE FROM Exits WHERE id = p_exit_id;
  COMMIT;
END
