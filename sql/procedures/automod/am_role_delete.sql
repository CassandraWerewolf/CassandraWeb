-- am_role_delete: remove a role from a template, with its lists. Its owner
-- or a level 1 admin, in Edit mode; not a role a game's seat was given (copy
-- the template instead).
--
-- Access: player, staff, admin
-- Called by: DELETE /api/automod/templates/:id/roles/:role
--   (inventory: werewolf/automod/edit_functions.php update_roles)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id),
--   p_role_id (AM_roles.id, a role of the template)
-- Returns: nothing
-- Errors: not_allowed; am_template_not_found; am_not_owner; am_not_in_edit;
--   am_role_not_found; role_in_use
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_role_delete`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_role_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Remove a role from a template, with its lists. Its owner or a level 1 admin, in Edit mode; not a role a game''s seat was given (copy the template instead).'
BEGIN
  DECLARE v_mode varchar(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL am_template_lock(p_user_id, p_template_id, 1, v_mode);
  IF NOT EXISTS (SELECT 1 FROM AM_roles WHERE id = p_role_id AND template_id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_role_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM Seats WHERE automod_role_id = p_role_id OR automod_promoted_id = p_role_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'role_in_use';
  END IF;
  DELETE FROM AM_role_lists WHERE am_role_id = p_role_id;
  DELETE FROM AM_roles WHERE id = p_role_id;
  COMMIT;
END
