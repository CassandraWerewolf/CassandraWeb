-- physics_item_save: add an item, or change one, and give it to its owner.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/items, PUT …/items/:item
--   (inventory: werewolf/configure_physics_functions.php submit_new_item,
--   submit_edit_item, insert_item, give_item_to_player, give_item_to_loc)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_item_id (NULL:
--   add one); p_data: a JSON object with physics_item_fields' fields, plus
--   template (an item template of the game; on add, null or missing makes a
--   template from the item's fields, as the old page did; a new item takes
--   the template's values for the fields it doesn't give) and owner
--   ({"seat": id} a seat of the game, {"user": id} one of its moderators,
--   {"location": id} a location of the game, or null: nobody). A missing
--   field keeps its value.
-- Returns: one row: id
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   item_not_found; template_not_found; room_not_found; bad_owner;
--   bad_physics_value; bad_color
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_save`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_item_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add an item, or change one, and give it to its owner.'
BEGIN
  DECLARE v_id int unsigned DEFAULT p_item_id;
  DECLARE v_template int unsigned DEFAULT NULL;
  DECLARE v_name varchar(255) DEFAULT 'Unnamed Item';
  DECLARE v_description mediumtext DEFAULT NULL;
  DECLARE v_visibility varchar(10) DEFAULT 'conceal';
  DECLARE v_mobility varchar(10) DEFAULT 'nonphys';
  DECLARE v_room, v_old_room int unsigned DEFAULT NULL;
  DECLARE v_alias varchar(255) DEFAULT NULL;
  DECLARE v_color varchar(20) DEFAULT '#000000';
  DECLARE v_old_name varchar(100);
  DECLARE v_owner longtext;
  DECLARE v_seat, v_user, v_loc int unsigned DEFAULT NULL;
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
    IF NOT EXISTS (SELECT 1 FROM Items WHERE id = v_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'item_not_found';
    END IF;
    SELECT i.template_id, i.name, i.description, i.visibility, i.mobility, i.room_id, i.room_alias, i.room_color
      INTO v_template, v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color
      FROM Items i WHERE i.id = v_id FOR UPDATE;
    SET v_old_room = v_room, v_old_name = v_name;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.template') THEN
    SET v_template = physics_json_id(p_data, '$.template');
    IF v_template IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Item_templates WHERE id = v_template AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'template_not_found';
    END IF;
  END IF;
  IF v_id IS NULL AND v_template IS NOT NULL THEN
    SELECT t.name, t.description, t.visibility, t.mobility, t.room_id, t.room_alias, t.room_color
      INTO v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color
      FROM Item_templates t WHERE t.id = v_template;
  END IF;
  CALL physics_item_fields(p_game_id, p_data, v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color);

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.owner') THEN
    SET v_owner = JSON_EXTRACT(p_data, '$.owner');
    IF JSON_TYPE(v_owner) = 'OBJECT' AND JSON_LENGTH(v_owner) = 1 THEN
      SET v_seat = physics_json_id(v_owner, '$.seat'), v_user = physics_json_id(v_owner, '$.user'),
          v_loc = physics_json_id(v_owner, '$.location');
      IF NOT ((v_seat IS NOT NULL AND EXISTS (SELECT 1 FROM Seats WHERE id = v_seat AND game_id = p_game_id))
           OR (v_user IS NOT NULL AND EXISTS (SELECT 1 FROM Moderators WHERE user_id = v_user AND game_id = p_game_id))
           OR (v_loc IS NOT NULL AND EXISTS (SELECT 1 FROM Locations WHERE id = v_loc AND game_id = p_game_id))) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_owner';
      END IF;
    ELSEIF JSON_TYPE(v_owner) <> 'NULL' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_owner';
    END IF;
  END IF;

  IF v_id IS NULL THEN
    IF v_template IS NULL THEN
      INSERT INTO Item_templates (game_id, name, description, visibility, mobility, room_id, room_alias, room_color)
      VALUES (p_game_id, v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color);
      SET v_template = LAST_INSERT_ID();
    END IF;
    INSERT INTO Items (game_id, template_id, name, description, visibility, mobility, room_id, room_alias, room_color, created)
    VALUES (p_game_id, v_template, v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color, NOW());
    SET v_id = LAST_INSERT_ID();
  ELSE
    UPDATE Items SET template_id = v_template, name = v_name, description = v_description, visibility = v_visibility,
           mobility = v_mobility, room_id = v_room, room_alias = v_alias, room_color = v_color
     WHERE id = v_id;
    CALL physics_item_resync(p_game_id, v_id, v_old_room, v_old_name);
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.owner') THEN
    CALL physics_item_give(p_game_id, v_id, v_seat, v_user, v_loc);
  END IF;
  COMMIT;
  SELECT v_id AS id;
END
