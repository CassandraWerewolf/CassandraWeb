-- physics_location_delete: delete a location with its exit links. Items lying
-- there belong to nobody afterwards.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/physics/locations/:loc (inventory:
--   werewolf/configure_physics_functions.php delete_loc)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_loc_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   location_not_found; location_occupied (a seat stands there: move it
--   first, so its rooms and sub-thread follow)
--
-- The old delete left items and seats pointing at the deleted location.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_location_delete`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_loc_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Delete a location with its exit links. Items lying there belong to nobody afterwards.'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  IF NOT EXISTS (SELECT 1 FROM Locations WHERE id = p_loc_id AND game_id = p_game_id FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'location_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM Seats WHERE loc_id = p_loc_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'location_occupied';
  END IF;
  UPDATE Items SET loc_id = NULL WHERE loc_id = p_loc_id;
  DELETE FROM Loc_exits WHERE loc_from_id = p_loc_id OR loc_to_id = p_loc_id;
  DELETE FROM Locations WHERE id = p_loc_id;
  COMMIT;
END
