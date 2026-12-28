-- am_template_set_ruleset: replace a template's rule set, the BBCode post
-- Cassandra puts at the head of each game's thread. Its owner or a level 1
-- admin, in Edit mode.
--
-- Access: player, staff, admin
-- Called by: PUT /api/automod/templates/:id/ruleset
--   (inventory: werewolf/automod/edit_functions.php update_rules, which
--   wrote rulesets/NN_ruleset.txt)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id);
--   p_ruleset (at most 100,000 characters; empty clears it)
-- Returns: nothing
-- Errors: not_allowed; am_template_not_found; am_not_owner; am_not_in_edit;
--   bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_set_ruleset`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_ruleset mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Replace a template''s rule set, the BBCode post Cassandra puts at the head of each game''s thread. Its owner or a level 1 admin, in Edit mode.'
BEGIN
  DECLARE v_mode varchar(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_ruleset IS NULL OR CHAR_LENGTH(p_ruleset) > 100000 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  START TRANSACTION;
  CALL am_template_lock(p_user_id, p_template_id, 1, v_mode);
  UPDATE AM_template SET ruleset = p_ruleset WHERE id = p_template_id;
  COMMIT;
END
