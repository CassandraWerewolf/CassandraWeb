-- physics_location_save: add a location, or change one.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/locations, PUT …/locations/:loc
--   (inventory: werewolf/configure_physics_functions.php submit_new_loc,
--   submit_edit_loc, edit_loc, insert_loc, create_room_for_loc)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_loc_id (NULL:
--   add one); p_data: a JSON object with any of: name (text, at most 60;
--   blank: "Unnamed Location"), description, comment (cleaned HTML, from
--   Node), room (a room id of the game, "new" or null), subgame (a sub-thread
--   of this game, or null), visibility ('None', 'Search', 'Full'), lock
--   ('Off', 'On', 'Secure'). A missing field keeps its value (on add: the
--   default).
-- Returns: one row: id
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   location_not_found; room_not_found; bad_subgame; bad_physics_value
--
-- A changed room or sub-thread moves the seats standing there with it (the
-- old page left them in the old room: they no longer belonged to it).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_location_save`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_loc_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a location, or change one.'
BEGIN
  DECLARE v_id int unsigned DEFAULT p_loc_id;
  DECLARE v_name varchar(255) DEFAULT 'Unnamed Location';
  DECLARE v_description, v_comment mediumtext DEFAULT NULL;
  DECLARE v_room, v_sub, v_old_room, v_old_sub int unsigned DEFAULT NULL;
  DECLARE v_visibility varchar(10) DEFAULT 'Full';
  DECLARE v_lock varchar(10) DEFAULT 'Off';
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
  IF v_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM Locations WHERE id = v_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'location_not_found';
    END IF;
    SELECT l.name, l.description, l.comment, l.room_id, l.subgame_id, l.visibility, l.`lock`
      INTO v_name, v_description, v_comment, v_room, v_sub, v_visibility, v_lock
      FROM Locations l WHERE l.id = v_id FOR UPDATE;
    SET v_old_room = v_room, v_old_sub = v_sub;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.name') THEN
    SET v_name = COALESCE(NULLIF(TRIM(physics_json_text(p_data, '$.name')), ''), 'Unnamed Location');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.description') THEN
    SET v_description = NULLIF(physics_json_text(p_data, '$.description'), '');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.comment') THEN
    SET v_comment = NULLIF(physics_json_text(p_data, '$.comment'), '');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.visibility') THEN
    SET v_visibility = physics_json_text(p_data, '$.visibility');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.lock') THEN
    SET v_lock = physics_json_text(p_data, '$.lock');
  END IF;
  IF CHAR_LENGTH(v_name) > 60 OR v_visibility IS NULL OR v_visibility NOT IN ('None', 'Search', 'Full')
     OR v_lock IS NULL OR v_lock NOT IN ('Off', 'On', 'Secure') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.subgame') THEN
    SET v_sub = physics_json_id(p_data, '$.subgame');
    IF v_sub IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Games WHERE id = v_sub AND parent_game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_subgame';
    END IF;
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.room') THEN
    CALL physics_room_check(p_game_id, p_data, '$.room', 1, v_name, v_room);
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO Locations (game_id, name, description, comment, subgame_id, room_id, visibility, `lock`, created)
    VALUES (p_game_id, v_name, v_description, v_comment, v_sub, v_room, v_visibility, v_lock, NOW());
    SET v_id = LAST_INSERT_ID();
  ELSE
    UPDATE Locations SET name = v_name, description = v_description, comment = v_comment, subgame_id = v_sub,
           room_id = v_room, visibility = v_visibility, `lock` = v_lock
     WHERE id = v_id;
    CALL physics_location_sync(p_game_id, v_id, v_old_room, v_old_sub);
  END IF;
  COMMIT;
  SELECT v_id AS id;
END
