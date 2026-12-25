-- physics_seat_set: a seat's place in the world: its location, moves used,
-- its own limits, and the mod chat that physics messages go to.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/physics/seats/:seat (inventory:
--   werewolf/configure_physics_functions.php submit_edit_player,
--   set_player_modchat)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_seat_id; p_data:
--   a JSON object with any of: location (a location of the game, or null:
--   nowhere), moves (moves used this phase, 0-9999), moveLimit, itemLimit
--   (this seat's own limits, 0-9999; null: the game's), modChat (a room of
--   the game, or null). A missing field keeps its value.
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   seat_not_found; location_not_found; room_not_found; bad_physics_value
--
-- A new location goes through physics_seat_place: rooms, notices and
-- sub-thread follow.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_seat_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A seat''s place in the world: its location, moves used, its own limits, and the mod chat that physics messages go to.'
BEGIN
  DECLARE v_loc, v_moves, v_move_limit, v_item_limit, v_modchat int unsigned DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_data IS NULL OR JSON_VALID(p_data) = 0 OR JSON_TYPE(p_data) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
  END IF;
  SELECT s.phys_moves, s.phys_move_limit, s.phys_item_limit, s.modchat_id
    INTO v_moves, v_move_limit, v_item_limit, v_modchat
    FROM Seats s WHERE s.id = p_seat_id FOR UPDATE;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.moves') THEN
    SET v_moves = physics_json_id(p_data, '$.moves');
    IF v_moves IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
    END IF;
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.moveLimit') THEN
    SET v_move_limit = physics_json_id(p_data, '$.moveLimit');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.itemLimit') THEN
    SET v_item_limit = physics_json_id(p_data, '$.itemLimit');
  END IF;
  IF v_moves > 9999 OR v_move_limit > 9999 OR v_item_limit > 9999 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.modChat') THEN
    CALL physics_room_check(p_game_id, p_data, '$.modChat', 0, NULL, v_modchat);
  END IF;
  UPDATE Seats SET phys_moves = v_moves, phys_move_limit = v_move_limit, phys_item_limit = v_item_limit,
         modchat_id = v_modchat
   WHERE id = p_seat_id;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.location') THEN
    SET v_loc = physics_json_id(p_data, '$.location');
    IF v_loc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Locations WHERE id = v_loc AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'location_not_found';
    END IF;
    CALL physics_seat_place(p_game_id, p_seat_id, v_loc);
  END IF;
  COMMIT;
END
