-- am_template_create: a new automod template, yours, in Edit mode.
--
-- Access: player, staff, admin
-- Called by: POST /api/automod/templates
--   (inventory: werewolf/automod/new_template.php)
-- Parameters: p_user_id (the logged-in user); p_data: a JSON object with a
--   name and any other of am_template_info_write's fields (the rest: no
--   description, 0 players, one set of 0, reveals on, random N0 views on,
--   no priest, no random Tinker or White Hat), and ruleset (the rule set it
--   starts with, at most 100,000 characters; Node sends the starter text,
--   server/src/automod/texts.ts; missing: none)
-- Returns: one row: id
-- Errors: not_allowed (no logged-in user); bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_create`(IN p_user_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Create a new automod template of yours in Edit mode'
BEGIN
  DECLARE v_id int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_data IS NULL OR JSON_VALID(p_data) = 0 OR NOT JSON_CONTAINS_PATH(p_data, 'one', '$.name')
     OR (JSON_CONTAINS_PATH(p_data, 'one', '$.ruleset')
         AND (JSON_TYPE(JSON_EXTRACT(p_data, '$.ruleset')) <> 'STRING'
              OR CHAR_LENGTH(JSON_UNQUOTE(JSON_EXTRACT(p_data, '$.ruleset'))) > 100000)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;

  START TRANSACTION;
  INSERT INTO AM_template (owner_id, name, description, num_players, num_player_sets, ruleset, mode)
  VALUES (p_user_id, 'New template', '', 0, '0', COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_data, '$.ruleset')), ''), 'Edit');
  SET v_id = LAST_INSERT_ID();
  CALL am_template_info_write(v_id, p_data);
  COMMIT;
  SELECT v_id AS id;
END
