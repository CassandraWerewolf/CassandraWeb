-- physics_exit_save: add an exit, or change one, with the places it leads
-- from and to.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/exits, PUT …/exits/:exit
--   (inventory: werewolf/configure_physics_functions.php submit_new_exit,
--   submit_edit_exit, insert_exit, insert_exit_loc_map, delete_exit_loc_map)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_exit_id (NULL:
--   add one); p_data: a JSON object with any of: name (text, at most 100;
--   blank: "Out"), travelText, comment (cleaned HTML, from Node), key (an
--   item template of the game a seat must hold to pass, or null), links
--   ([{from, to}]: locations of the game; at most one link from each place;
--   given, it replaces the exit's links). A missing field keeps its value.
-- Returns: one row: id
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   exit_not_found; template_not_found; location_not_found; bad_physics_value
--   (also: two links from one place)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_exit_save`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_exit_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add an exit, or change one, with the places it leads from and to.'
BEGIN
  DECLARE v_id int unsigned DEFAULT p_exit_id;
  DECLARE v_name varchar(255) DEFAULT 'Out';
  DECLARE v_travel, v_comment mediumtext DEFAULT NULL;
  DECLARE v_key int unsigned DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_data IS NULL OR JSON_VALID(p_data) = 0 OR JSON_TYPE(p_data) <> 'OBJECT'
     OR (JSON_CONTAINS_PATH(p_data, 'one', '$.links') AND JSON_TYPE(JSON_EXTRACT(p_data, '$.links')) <> 'ARRAY') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  IF v_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM Exits WHERE id = v_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'exit_not_found';
    END IF;
    SELECT e.name, e.travel_text, e.comment, e.template_id INTO v_name, v_travel, v_comment, v_key
      FROM Exits e WHERE e.id = v_id FOR UPDATE;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.name') THEN
    SET v_name = COALESCE(NULLIF(TRIM(physics_json_text(p_data, '$.name')), ''), 'Out');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.travelText') THEN
    SET v_travel = NULLIF(physics_json_text(p_data, '$.travelText'), '');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.comment') THEN
    SET v_comment = NULLIF(physics_json_text(p_data, '$.comment'), '');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.key') THEN
    SET v_key = physics_json_id(p_data, '$.key');
    IF v_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Item_templates WHERE id = v_key AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'template_not_found';
    END IF;
  END IF;
  IF CHAR_LENGTH(v_name) > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO Exits (game_id, name, travel_text, comment, template_id, created)
    VALUES (p_game_id, v_name, v_travel, v_comment, v_key, NOW());
    SET v_id = LAST_INSERT_ID();
  ELSE
    UPDATE Exits SET name = v_name, travel_text = v_travel, comment = v_comment, template_id = v_key WHERE id = v_id;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.links') THEN
    DROP TEMPORARY TABLE IF EXISTS physics_links;
    CREATE TEMPORARY TABLE physics_links (loc_from int unsigned, loc_to int unsigned);
    INSERT INTO physics_links (loc_from, loc_to)
    SELECT j.loc_from, j.loc_to
      FROM JSON_TABLE(JSON_EXTRACT(p_data, '$.links'), '$[*]'
             COLUMNS (loc_from bigint PATH '$.from' ERROR ON ERROR, loc_to bigint PATH '$.to' ERROR ON ERROR)) j;
    IF EXISTS (SELECT 1 FROM physics_links WHERE loc_from IS NULL OR loc_to IS NULL)
       OR (SELECT COUNT(*) FROM physics_links) <> (SELECT COUNT(DISTINCT loc_from) FROM physics_links) THEN
      DROP TEMPORARY TABLE physics_links;
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
    END IF;
    IF EXISTS (SELECT 1 FROM physics_links k
                WHERE NOT EXISTS (SELECT 1 FROM Locations l WHERE l.id = k.loc_from AND l.game_id = p_game_id)
                   OR NOT EXISTS (SELECT 1 FROM Locations l WHERE l.id = k.loc_to AND l.game_id = p_game_id)) THEN
      DROP TEMPORARY TABLE physics_links;
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'location_not_found';
    END IF;
    DELETE FROM Loc_exits WHERE exit_id = v_id;
    INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id) SELECT loc_from, loc_to, v_id FROM physics_links;
    DROP TEMPORARY TABLE physics_links;
  END IF;
  COMMIT;
  SELECT v_id AS id;
END
