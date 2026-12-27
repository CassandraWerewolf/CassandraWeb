-- am_template_delete: remove a template, its roles and their lists. Its
-- owner or a level 1 admin, in Edit mode, and only while no game was made
-- from it (games keep their template: copy it instead).
--
-- Access: player, staff, admin
-- Called by: DELETE /api/automod/templates/:id
--   (inventory: werewolf/automod/delete.php, which also deleted the rule
--   set file; old bug 20: it worked in any mode)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id)
-- Returns: nothing
-- Errors: not_allowed; am_template_not_found; am_not_owner; am_not_in_edit;
--   am_template_in_use
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_delete`(
    IN p_user_id int unsigned, IN p_template_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Remove a template, its roles and their lists. Its owner or a level 1 admin, in Edit mode, and only while no game was made from it (games keep their template: copy it instead).'
BEGIN
  DECLARE v_mode varchar(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL am_template_lock(p_user_id, p_template_id, 1, v_mode);
  IF EXISTS (SELECT 1 FROM Games WHERE automod_id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_in_use';
  END IF;
  DELETE l FROM AM_role_lists l JOIN AM_roles r ON r.id = l.am_role_id WHERE r.template_id = p_template_id;
  DELETE FROM AM_roles WHERE template_id = p_template_id;
  DELETE FROM AM_template WHERE id = p_template_id;
  COMMIT;
END
