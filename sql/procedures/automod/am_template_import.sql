-- am_template_import: a new template of yours, in Edit mode, from a JSON
-- file (export's format, with each role in the database's form: Node turns
-- the file's role keys into Cassandra role ids).
--
-- Access: player, staff, admin
-- Called by: POST /api/automod/templates/import (new in the rebuild)
-- Parameters: p_user_id (the logged-in user); p_document: a JSON object:
--   format "cassandra-automod-template", version 1, a name and the other
--   fields of am_template_info_write, ruleset (at most 100,000
--   characters), roles (at most 100, each am_role_write's JSON). Node has
--   checked its shape and size (at most 1 MB).
-- Returns: one row: id
-- Errors: not_allowed; bad_automod_value (not the format or version, or a
--   value that doesn't fit)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_import`(IN p_user_id int unsigned, IN p_document longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A new template of yours, in Edit mode, from a JSON file (export''s format, with each role in the database''s form: Node turns the file''s role keys into Cassandra role ids).'
BEGIN
  DECLARE v_id, v_role int unsigned;
  DECLARE v_i, v_n int DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_document IS NULL OR JSON_VALID(p_document) = 0 OR JSON_TYPE(p_document) <> 'OBJECT'
     OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_document, '$.format')), '') <> 'cassandra-automod-template'
     OR COALESCE(JSON_EXTRACT(p_document, '$.version'), '') <> '1'
     OR NOT JSON_CONTAINS_PATH(p_document, 'one', '$.name')
     OR COALESCE(JSON_TYPE(JSON_EXTRACT(p_document, '$.ruleset')), '') <> 'STRING'
     OR CHAR_LENGTH(JSON_UNQUOTE(JSON_EXTRACT(p_document, '$.ruleset'))) > 100000
     OR COALESCE(JSON_TYPE(JSON_EXTRACT(p_document, '$.roles')), '') <> 'ARRAY'
     OR JSON_LENGTH(p_document, '$.roles') > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;

  START TRANSACTION;
  INSERT INTO AM_template (owner_id, name, description, num_players, num_player_sets, ruleset, mode)
  VALUES (p_user_id, 'New template', '', 0, '0', JSON_UNQUOTE(JSON_EXTRACT(p_document, '$.ruleset')), 'Edit');
  SET v_id = LAST_INSERT_ID();
  CALL am_template_info_write(v_id, p_document);
  SET v_n = JSON_LENGTH(p_document, '$.roles');
  WHILE v_i < v_n DO
    CALL am_role_write(v_id, NULL, JSON_EXTRACT(p_document, CONCAT('$.roles[', v_i, ']')), v_role);
    SET v_i = v_i + 1;
  END WHILE;
  COMMIT;
  SELECT v_id AS id;
END
