-- physics_template_save: add an item template, or change one (and, if
-- asked, every item made from it).
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/templates, PUT …/templates/:tpl
--   (inventory: werewolf/configure_physics_functions.php
--   submit_new_item_temp, submit_edit_item_temp, insert_item_temp,
--   item_update)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_template_id
--   (NULL: add one); p_data: a JSON object with physics_item_fields' fields,
--   plus applyToItems (true: copy the template's fields to its items). A
--   missing field keeps its value (on add: the default).
-- Returns: one row: id
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   template_not_found; room_not_found; bad_physics_value; bad_color
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_template_save`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_template_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add an item template, or change one (and, if asked, every item made from it).'
BEGIN
  DECLARE v_id int unsigned DEFAULT p_template_id;
  DECLARE v_name varchar(255) DEFAULT 'Unnamed Item';
  DECLARE v_description mediumtext DEFAULT NULL;
  DECLARE v_visibility varchar(10) DEFAULT 'conceal';
  DECLARE v_mobility varchar(10) DEFAULT 'nonphys';
  DECLARE v_room int unsigned DEFAULT NULL;
  DECLARE v_alias varchar(255) DEFAULT NULL;
  DECLARE v_color varchar(20) DEFAULT '#000000';
  DECLARE v_item, v_old_room int unsigned;
  DECLARE v_old_name varchar(100);
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_items CURSOR FOR SELECT i.id, i.room_id, i.name FROM Items i WHERE i.template_id = v_id ORDER BY i.id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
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
    IF NOT EXISTS (SELECT 1 FROM Item_templates WHERE id = v_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'template_not_found';
    END IF;
    SELECT t.name, t.description, t.visibility, t.mobility, t.room_id, t.room_alias, t.room_color
      INTO v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color
      FROM Item_templates t WHERE t.id = v_id FOR UPDATE;
  END IF;
  CALL physics_item_fields(p_game_id, p_data, v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color);

  IF v_id IS NULL THEN
    INSERT INTO Item_templates (game_id, name, description, visibility, mobility, room_id, room_alias, room_color)
    VALUES (p_game_id, v_name, v_description, v_visibility, v_mobility, v_room, v_alias, v_color);
    SET v_id = LAST_INSERT_ID();
  ELSE
    UPDATE Item_templates SET name = v_name, description = v_description, visibility = v_visibility, mobility = v_mobility,
           room_id = v_room, room_alias = v_alias, room_color = v_color
     WHERE id = v_id;
    IF JSON_EXTRACT(p_data, '$.applyToItems') = 'true' THEN
      OPEN c_items;
      each_item: LOOP
        SET v_done = 0;
        FETCH c_items INTO v_item, v_old_room, v_old_name;
        IF v_done THEN LEAVE each_item; END IF;
        UPDATE Items SET name = v_name, description = v_description, visibility = v_visibility, mobility = v_mobility,
               room_id = v_room, room_alias = v_alias, room_color = v_color
         WHERE id = v_item;
        CALL physics_item_resync(p_game_id, v_item, v_old_room, v_old_name);
      END LOOP;
      CLOSE c_items;
    END IF;
  END IF;
  COMMIT;
  SELECT v_id AS id;
END
