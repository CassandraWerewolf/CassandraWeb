-- am_template_copy: copy any template, its roles, lists and rule set, as a
-- new template of yours in Edit mode, named "<name> (copy)".
--
-- Access: player, staff, admin
-- Called by: POST /api/automod/templates/:id/copy
--   (inventory: werewolf/automod/copy_template.php)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id)
-- Returns: one row: id (the copy)
-- Errors: not_allowed; am_template_not_found
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_copy`(
    IN p_user_id int unsigned, IN p_template_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Copy any template, its roles, lists and rule set, as a new template of yours in Edit mode, named "<name> (copy)".'
BEGIN
  DECLARE v_id, v_old, v_new int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_roles CURSOR FOR SELECT r.id FROM AM_roles r WHERE r.template_id = p_template_id ORDER BY r.id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  START TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM AM_template WHERE id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_not_found';
  END IF;
  INSERT INTO AM_template (owner_id, name, description, ruleset, num_players, num_player_sets, role_reveal, random_n0, priest_type,
                           random_tinker, random_whitehat, mode)
  SELECT p_user_id, CONCAT(LEFT(t.name, 73), ' (copy)'), t.description, t.ruleset, t.num_players, t.num_player_sets, t.role_reveal,
         t.random_n0, t.priest_type, t.random_tinker, t.random_whitehat, 'Edit'
    FROM AM_template t WHERE t.id = p_template_id;
  SET v_id = LAST_INSERT_ID();

  OPEN c_roles;
  each_role: LOOP
    SET v_done = 0;
    FETCH c_roles INTO v_old;
    IF v_done THEN LEAVE each_role; END IF;
    INSERT INTO AM_roles (template_id, role_id, side, game_action, action_desc, group_name, n0_view_kind, view_hits_all, view_show,
                          view_show_role_id, view_show_text, reveal_kind, reveal_text, `attribute`, a_hidden, parity, promotion_parity, require_role)
    SELECT v_id, r.role_id, r.side, r.game_action, r.action_desc, r.group_name, r.n0_view_kind, r.view_hits_all, r.view_show,
           r.view_show_role_id, r.view_show_text, r.reveal_kind, r.reveal_text, r.`attribute`, r.a_hidden, r.parity, r.promotion_parity, r.require_role
      FROM AM_roles r WHERE r.id = v_old;
    SET v_new = LAST_INSERT_ID();
    INSERT INTO AM_role_lists (am_role_id, list, role_id)
    SELECT v_new, l.list, l.role_id FROM AM_role_lists l WHERE l.am_role_id = v_old;
  END LOOP;
  CLOSE c_roles;
  COMMIT;
  SELECT v_id AS id;
END
