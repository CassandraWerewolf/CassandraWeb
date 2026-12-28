-- am_role_copy: add a copy of one of a template's roles, lists and all, to
-- the same template. Its owner only (as on the old site), in Edit mode.
--
-- Access: player, staff, admin
-- Called by: POST /api/automod/templates/:id/roles/:role/copy
--   (inventory: werewolf/automod/copy_role.php)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id),
--   p_role_id (AM_roles.id, a role of the template)
-- Returns: one row: id (the copy)
-- Errors: not_allowed; am_template_not_found; am_not_owner; am_not_in_edit;
--   am_copy_owner_only (an admin who isn't the owner); am_role_not_found;
--   bad_automod_value (the template has 100 roles)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_role_copy`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_role_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a copy of one of a template''s roles, lists and all, to the same template. Its owner only (as on the old site), in Edit mode.'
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
  IF NOT EXISTS (SELECT 1 FROM AM_template WHERE id = p_template_id AND owner_id = p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_copy_owner_only';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM AM_roles WHERE id = p_role_id AND template_id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_role_not_found';
  END IF;
  IF (SELECT COUNT(*) FROM AM_roles WHERE template_id = p_template_id) >= 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  INSERT INTO AM_roles (template_id, role_id, side, game_action, action_desc, group_name, n0_view_kind, view_hits_all, view_show,
                        view_show_role_id, view_show_text, reveal_kind, reveal_text, `attribute`, a_hidden, parity, promotion_parity, require_role)
  SELECT r.template_id, r.role_id, r.side, r.game_action, r.action_desc, r.group_name, r.n0_view_kind, r.view_hits_all, r.view_show,
         r.view_show_role_id, r.view_show_text, r.reveal_kind, r.reveal_text, r.`attribute`, r.a_hidden, r.parity, r.promotion_parity, r.require_role
    FROM AM_roles r WHERE r.id = p_role_id;
  SET v_id = LAST_INSERT_ID();
  INSERT INTO AM_role_lists (am_role_id, list, role_id)
  SELECT v_id, l.list, l.role_id FROM AM_role_lists l WHERE l.am_role_id = p_role_id;
  COMMIT;
  SELECT v_id AS id;
END
