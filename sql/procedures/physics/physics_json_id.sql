-- physics_json_id: a whole-number field of a physics edit (an id or a
-- limit), from its JSON.
--
-- Access: none
-- Called by: physics_exit_save, physics_import, physics_item_orders,
--   physics_item_save, physics_location_save, physics_room_check and
--   physics_seat_set
-- Parameters: p_json (an object), p_path ('$.room')
-- Returns: the number; NULL when the field is missing or JSON null
-- Errors: bad_physics_value (not a whole number from 0 to 4294967295)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `physics_json_id`(p_json longtext, p_path varchar(40))
  RETURNS int unsigned
  DETERMINISTIC
  NO SQL
  SQL SECURITY DEFINER
  COMMENT 'A whole-number field of a physics edit (an id or a limit), from its JSON.'
BEGIN
  DECLARE v_value longtext DEFAULT JSON_EXTRACT(p_json, p_path);
  IF v_value IS NULL OR JSON_TYPE(v_value) = 'NULL' THEN
    RETURN NULL;
  END IF;
  IF JSON_TYPE(v_value) NOT IN ('INTEGER', 'UNSIGNED INTEGER') OR CAST(v_value AS DECIMAL(20)) NOT BETWEEN 0 AND 4294967295 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
  END IF;
  RETURN CAST(v_value AS UNSIGNED);
END
