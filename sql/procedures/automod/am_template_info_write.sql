-- am_template_info_write: apply a template's settings from JSON. Only the
-- fields given change; each is checked.
--
-- Access: none
-- Called by: am_template_create, am_template_set_info, am_template_import,
--   inside their transactions (the template's row already locked)
-- Parameters: p_template_id (AM_template.id); p_data: a JSON object with any
--   of name (1-80 characters), description (text, at most 65,535), players
--   (0-50), playerSets (1-10 whole numbers, 0-50 each), roleReveal, randomN0,
--   randomTinker, randomWhiteHat (booleans), priest (none, choose, daykill, all,
--   passive)
-- Returns: nothing
-- Errors: bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_info_write`(
    IN p_template_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Apply a template''s settings from JSON. Only the fields given change; each is checked.'
BEGIN
  DECLARE v longtext;
  DECLARE v_bad int DEFAULT 0;
  DECLARE v_bool tinyint;

  IF p_data IS NULL OR JSON_VALID(p_data) = 0 OR JSON_TYPE(p_data) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.name') THEN
    SET v = JSON_EXTRACT(p_data, '$.name');
    IF JSON_TYPE(v) <> 'STRING' OR CHAR_LENGTH(TRIM(JSON_UNQUOTE(v))) NOT BETWEEN 1 AND 80 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
    END IF;
    UPDATE AM_template SET name = TRIM(JSON_UNQUOTE(v)) WHERE id = p_template_id;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.description') THEN
    SET v = JSON_EXTRACT(p_data, '$.description');
    IF JSON_TYPE(v) <> 'STRING' OR CHAR_LENGTH(JSON_UNQUOTE(v)) > 65535 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
    END IF;
    UPDATE AM_template SET description = JSON_UNQUOTE(v) WHERE id = p_template_id;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.players') THEN
    SET v = JSON_EXTRACT(p_data, '$.players');
    IF JSON_TYPE(v) <> 'INTEGER' OR v NOT BETWEEN 0 AND 50 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
    END IF;
    UPDATE AM_template SET num_players = v WHERE id = p_template_id;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.playerSets') THEN
    SET v = JSON_EXTRACT(p_data, '$.playerSets');
    IF JSON_TYPE(v) <> 'ARRAY' OR JSON_LENGTH(v) NOT BETWEEN 1 AND 10 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
    END IF;
    SELECT COUNT(*) INTO v_bad
      FROM JSON_TABLE(v, '$[*]' COLUMNS (n FOR ORDINALITY)) j
     WHERE JSON_TYPE(JSON_EXTRACT(v, CONCAT('$[', j.n - 1, ']'))) <> 'INTEGER'
        OR JSON_EXTRACT(v, CONCAT('$[', j.n - 1, ']')) NOT BETWEEN 0 AND 50;
    IF v_bad > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
    END IF;
    UPDATE AM_template
       SET num_player_sets = (SELECT GROUP_CONCAT(j.s ORDER BY j.n SEPARATOR ',')
                                FROM JSON_TABLE(v, '$[*]' COLUMNS (n FOR ORDINALITY, s int PATH '$')) j)
     WHERE id = p_template_id;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.priest') THEN
    SET v = JSON_EXTRACT(p_data, '$.priest');
    IF JSON_TYPE(v) <> 'STRING' OR JSON_UNQUOTE(v) NOT IN ('none', 'choose', 'daykill', 'all', 'passive') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
    END IF;
    UPDATE AM_template SET priest_type = JSON_UNQUOTE(v) WHERE id = p_template_id;
  END IF;

  IF JSON_CONTAINS_PATH(p_data, 'one', '$.roleReveal') THEN
    SET v_bool = am_json_bool(p_data, '$.roleReveal');
    IF v_bool IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value'; END IF;
    UPDATE AM_template SET role_reveal = IF(v_bool, 'yes', 'no') WHERE id = p_template_id;
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.randomN0') THEN
    SET v_bool = am_json_bool(p_data, '$.randomN0');
    IF v_bool IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value'; END IF;
    UPDATE AM_template SET random_n0 = IF(v_bool, 'yes', 'no') WHERE id = p_template_id;
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.randomTinker') THEN
    SET v_bool = am_json_bool(p_data, '$.randomTinker');
    IF v_bool IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value'; END IF;
    UPDATE AM_template SET random_tinker = v_bool WHERE id = p_template_id;
  END IF;
  IF JSON_CONTAINS_PATH(p_data, 'one', '$.randomWhiteHat') THEN
    SET v_bool = am_json_bool(p_data, '$.randomWhiteHat');
    IF v_bool IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value'; END IF;
    UPDATE AM_template SET random_whitehat = v_bool WHERE id = p_template_id;
  END IF;
END
