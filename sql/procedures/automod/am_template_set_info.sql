-- am_template_set_info: change a template's settings (only the fields
-- given). Its owner or a level 1 admin, in Edit mode.
--
-- Access: player, staff, admin
-- Called by: PUT /api/automod/templates/:id/info
--   (inventory: werewolf/automod/edit_functions.php update_name, update_info)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id);
--   p_data: a JSON object with any of am_template_info_write's fields
-- Returns: nothing
-- Errors: not_allowed; am_template_not_found; am_not_owner; am_not_in_edit;
--   bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_set_info`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_data longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change a template''s settings (only the fields given). Its owner or a level 1 admin, in Edit mode.'
BEGIN
  DECLARE v_mode varchar(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL am_template_lock(p_user_id, p_template_id, 1, v_mode);
  CALL am_template_info_write(p_template_id, p_data);
  COMMIT;
END
