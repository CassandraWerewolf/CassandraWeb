-- am_template_lock: the checks every template change starts with, with the
-- template's row locked: its owner or a level 1 admin, and (for changes to
-- the template itself) only while it is in Edit mode.
--
-- Access: none
-- Called by: am_role_copy, am_role_delete, am_role_save, am_template_delete,
--   am_template_set_info, am_template_set_mode and am_template_set_ruleset,
--   inside their transactions (inventory: werewolf/automod/template.php,
--   delete.php, change_mode.php; old bug 20: saves and deletes worked in any
--   mode)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id);
--   p_need_edit: 1 for a change that needs Edit mode; OUT p_mode: the template's
--   mode
-- Returns: nothing
-- Errors: not_allowed (no logged-in user); am_template_not_found;
--   am_not_owner; am_not_in_edit
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_lock`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_need_edit tinyint, OUT p_mode varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The checks every template change starts with, with the template''s row locked: its owner or a level 1 admin, and (for changes to the template itself) only while it is in Edit mode.'
BEGIN
  DECLARE v_owner int unsigned DEFAULT NULL;
  DECLARE v_level tinyint unsigned DEFAULT perm_active_level(p_user_id);
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET p_mode = NULL;
  IF v_level IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SET p_mode = NULL;
  SELECT t.owner_id, t.mode INTO v_owner, p_mode FROM AM_template t WHERE t.id = p_template_id FOR UPDATE;
  IF p_mode IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_not_found';
  END IF;
  IF v_owner <> p_user_id AND v_level <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_not_owner';
  END IF;
  IF p_need_edit = 1 AND p_mode <> 'Edit' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_not_in_edit';
  END IF;
END
