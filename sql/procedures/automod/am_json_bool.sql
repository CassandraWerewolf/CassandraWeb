-- am_json_bool: a JSON boolean as 1 or 0; NULL when the path is missing or
-- isn't a boolean.
--
-- Access: none
-- Called by: am_template_info_write, am_role_write
-- Parameters: p_json (a JSON document), p_path (a JSON path, '$.parity')
-- Returns: 1, 0 or NULL
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_json_bool`(p_json longtext, p_path varchar(100))
  RETURNS tinyint
  DETERMINISTIC
  CONTAINS SQL
  SQL SECURITY DEFINER
  COMMENT 'A JSON boolean as 1 or 0; NULL when the path is missing or isn''t a boolean.'
BEGIN
  DECLARE v longtext DEFAULT JSON_EXTRACT(p_json, p_path);
  IF v IS NULL OR JSON_TYPE(v) <> 'BOOLEAN' THEN
    RETURN NULL;
  END IF;
  RETURN IF(v = 'true', 1, 0);
END
