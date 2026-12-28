-- physics_item_fields: the fields item templates and items share, read from
-- an edit's JSON over the values they have now.
--
-- Access: none
-- Called by: physics_template_save, physics_item_save
-- Parameters: p_game_id; p_data: a JSON object with any of: name (text, at
--   most 100; blank: "Unnamed Item"), description (cleaned HTML, from
--   Node), visibility ('obvious', 'hide', 'conceal', 'invis'), mobility
--   ('fixed', 'heavy', 'mobile', 'nonphys'), room (a room id of the game, or
--   null), roomAlias (the name its holder shows in that room, at most 50,
--   or null), roomColor ('#rrggbb' or null); INOUT p_name, p_description,
--   p_visibility, p_mobility, p_room, p_alias (roomAlias), p_color
--   (roomColor): the values now, changed only where the field is given
-- Returns: the INOUT values
-- Errors: room_not_found; bad_physics_value; bad_color
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_fields`(
    IN p_game_id int unsigned, IN p_data longtext,
    INOUT p_name varchar(255), INOUT p_description mediumtext, INOUT p_visibility varchar(10),
    INOUT p_mobility varchar(10), INOUT p_room int unsigned, INOUT p_alias varchar(255), INOUT p_color varchar(20))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The fields item templates and items share, read from an edit''s JSON over the values they have now.'
BEGIN
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.name') THEN
    SET p_name = COALESCE(NULLIF(TRIM(physics_json_text(p_data, '$.name')), ''), 'Unnamed Item');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.description') THEN
    SET p_description = NULLIF(physics_json_text(p_data, '$.description'), '');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.visibility') THEN
    SET p_visibility = physics_json_text(p_data, '$.visibility');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.mobility') THEN
    SET p_mobility = physics_json_text(p_data, '$.mobility');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.roomAlias') THEN
    SET p_alias = NULLIF(TRIM(physics_json_text(p_data, '$.roomAlias')), '');
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.roomColor') THEN
    SET p_color = physics_json_text(p_data, '$.roomColor');
    IF p_color IS NOT NULL AND CAST(p_color AS BINARY) NOT REGEXP '^#[0-9A-Fa-f]{6}$' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_color';
    END IF;
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.room') THEN
    CALL physics_room_check(p_game_id, p_data, '$.room', 0, NULL, p_room);
  END IF;
  IF CHAR_LENGTH(p_name) > 100 OR CHAR_LENGTH(p_alias) > 50
     OR CAST(COALESCE(p_alias, '') AS BINARY) = '<!-- invis -->'
     OR p_visibility IS NULL OR p_visibility NOT IN ('obvious', 'hide', 'conceal', 'invis')
     OR p_mobility IS NULL OR p_mobility NOT IN ('fixed', 'heavy', 'mobile', 'nonphys') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
END
