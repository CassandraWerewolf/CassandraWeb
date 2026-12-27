-- am_json_text: a JSON string field, checked: 1 to p_max characters (not
-- just spaces), or JSON null when p_nullable. Anything else (missing, the
-- wrong type, too long) refuses.
--
-- Access: none
-- Called by: am_role_write
-- Parameters: p_json (a JSON object), p_path ('$.groupName'), p_max (the
--   most characters), p_nullable (1: null is allowed)
-- Returns: the text, or NULL
-- Errors: bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_json_text`(
    p_json longtext, p_path varchar(100), p_max int, p_nullable tinyint)
  RETURNS varchar(1000)
  DETERMINISTIC
  CONTAINS SQL
  SQL SECURITY DEFINER
  COMMENT 'A JSON string field, checked: 1 to p_max characters (not just spaces), or JSON null when p_nullable. Anything else (missing, the wrong type, too long) refuses.'
BEGIN
  DECLARE v longtext DEFAULT JSON_EXTRACT(p_json, p_path);
  IF v IS NOT NULL AND JSON_TYPE(v) = 'NULL' AND p_nullable = 1 THEN
    RETURN NULL;
  END IF;
  IF v IS NULL OR JSON_TYPE(v) <> 'STRING' OR CHAR_LENGTH(TRIM(JSON_UNQUOTE(v))) = 0 OR CHAR_LENGTH(JSON_UNQUOTE(v)) > p_max THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  RETURN JSON_UNQUOTE(v);
END
