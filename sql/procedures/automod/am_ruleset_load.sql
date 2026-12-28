-- am_ruleset_load: put a rule set file's text into its template, unless the
-- template already has one (p_replace: replace it anyway).
--
-- Access: none
-- Called by: npm run automod:rulesets (server/src/db/automod-rulesets.ts),
--   as the admin connection, once at rollout (inventory:
--   werewolf/automod/rulesets/*)
-- Parameters: p_template_id (AM_template.id); p_ruleset (the file's text,
--   UTF-8, at most 100,000 characters); p_replace (1: replace a rule set already
--   there)
-- Returns: one row: result (loaded, kept: it had one, or no_template)
-- Errors: bad_automod_value (no text, or too long)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_ruleset_load`(
    IN p_template_id int unsigned, IN p_ruleset mediumtext, IN p_replace tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Put a rule set file''s text into its template, unless the template already has one (p_replace: replace it anyway).'
BEGIN
  DECLARE v_old mediumtext DEFAULT NULL;
  DECLARE v_result varchar(20) DEFAULT 'no_template';
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_old = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_ruleset IS NULL OR p_ruleset NOT REGEXP '[^[:space:]]' OR CHAR_LENGTH(p_ruleset) > 100000 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  START TRANSACTION;
  SELECT t.ruleset INTO v_old FROM AM_template t WHERE t.id = p_template_id FOR UPDATE;
  IF v_old IS NOT NULL THEN
    IF v_old = '' OR p_replace = 1 THEN
      UPDATE AM_template SET ruleset = p_ruleset WHERE id = p_template_id;
      SET v_result = 'loaded';
    ELSE
      SET v_result = 'kept';
    END IF;
  END IF;
  COMMIT;
  SELECT v_result AS result;
END
