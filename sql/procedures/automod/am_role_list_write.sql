-- am_role_list_write: replace one of a template role's role lists.
--
-- Access: none
-- Called by: am_role_write, inside its caller's transaction
-- Parameters: p_am_role_id (AM_roles.id); p_list (n0_knows,
--   n0_view_exclude, view_hits, promotion); p_items: a JSON array of
--   catalog role ids (a repeat counts once)
-- Returns: nothing
-- Errors: bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_role_list_write`(
    IN p_am_role_id int unsigned, IN p_list varchar(20), IN p_items longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Replace one of a template role''s role-id lists'
BEGIN
  DECLARE v_bad int DEFAULT 0;
  IF p_items IS NULL OR JSON_TYPE(p_items) <> 'ARRAY' OR JSON_LENGTH(p_items) > 18 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  SELECT COUNT(*) INTO v_bad
    FROM JSON_TABLE(p_items, '$[*]' COLUMNS (n FOR ORDINALITY)) j
   WHERE JSON_TYPE(JSON_EXTRACT(p_items, CONCAT('$[', j.n - 1, ']'))) <> 'INTEGER'
      OR NOT am_catalog_role(JSON_EXTRACT(p_items, CONCAT('$[', j.n - 1, ']')));
  IF v_bad > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  DELETE FROM AM_role_lists WHERE am_role_id = p_am_role_id AND list = p_list;
  INSERT INTO AM_role_lists (am_role_id, list, role_id)
  SELECT DISTINCT p_am_role_id, p_list, j.r FROM JSON_TABLE(p_items, '$[*]' COLUMNS (r int unsigned PATH '$')) j;
END
