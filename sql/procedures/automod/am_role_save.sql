-- am_role_save: add a role to a template, or replace one. Its owner or a
-- level 1 admin, in Edit mode.
--
-- Access: player, staff, admin
-- Called by: POST /api/automod/templates/:id/roles, PUT …/roles/:role
--   (inventory: werewolf/automod/edit_functions.php update_roles, which
--   saved the whole role table at once)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id);
--   p_role_id (NULL: add one); p_data: am_role_write's JSON
-- Returns: one row: id
-- Errors: not_allowed; am_template_not_found; am_not_owner; am_not_in_edit;
--   am_role_not_found; bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_role_save`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_role_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a role to a template, or replace one. Its owner or a level 1 admin, in Edit mode.'
BEGIN
  DECLARE v_mode varchar(10);
  DECLARE v_id int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL am_template_lock(p_user_id, p_template_id, 1, v_mode);
  IF (SELECT COUNT(*) FROM AM_roles WHERE template_id = p_template_id) >= 100 AND p_role_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  CALL am_role_write(p_template_id, p_role_id, p_data, v_id);
  COMMIT;
  SELECT v_id AS id;
END
