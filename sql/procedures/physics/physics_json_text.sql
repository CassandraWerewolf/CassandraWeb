-- physics_json_text: a text field of a physics edit, from its JSON.
--
-- Access: none
-- Called by: physics_exit_save, physics_import, physics_item_fields and
--   physics_location_save
-- Parameters: p_json (an object), p_path ('$.name')
-- Returns: the text; NULL when the field is missing or JSON null
-- Errors: bad_physics_value (the field isn't a string)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `physics_json_text`(p_json longtext, p_path varchar(40))
  RETURNS mediumtext
  DETERMINISTIC
  NO SQL
  SQL SECURITY DEFINER
  COMMENT 'A text field of a physics edit, from its JSON.'
BEGIN
  DECLARE v_value longtext DEFAULT JSON_EXTRACT(p_json, p_path);
  IF v_value IS NULL OR JSON_TYPE(v_value) = 'NULL' THEN
    RETURN NULL;
  END IF;
  IF JSON_TYPE(v_value) <> 'STRING' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
  RETURN JSON_UNQUOTE(v_value);
END
