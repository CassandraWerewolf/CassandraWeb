-- am_template_set_mode: move a template between Edit, Test and Active. Its
-- owner or a level 1 admin, by the editor's rules (Decision I, 2026-12-25):
--   Edit → Test: a level 1 admin only, and the template must be ready
--     (am_template_problem);
--   Edit → Active: never (through Test);
--   Test ↔ Active: the owner or an admin;
--   back to Edit: only while no unfinished game uses it.
-- The same mode again changes nothing.
--
-- Access: player, staff, admin
-- Called by: PUT /api/automod/templates/:id/mode
--   (inventory: werewolf/automod/change_mode.php, edit_functions.php
--   mode_select; old bug 20: the server took any mode)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id),
--   p_mode (Edit, Test or Active)
-- Returns: nothing
-- Errors: not_allowed; am_template_not_found; am_not_owner;
--   bad_automod_value; am_bad_mode_move; am_test_needs_admin;
--   am_template_not_ready; am_games_running
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_set_mode`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_mode varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Move a template between Edit, Test and Active. Its owner or a level 1 admin, by the editor''s rules (Decision I, 2026-12-25): Edit → Test: a level 1 admin only, and the template must be ready (am_template_problem); Edit → Active: never (through Test); Test ↔ Active: the owner or an admin; back to Edit: only while no unfinished game uses it. The same mode again changes nothing.'
BEGIN
  DECLARE v_mode varchar(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL am_template_lock(p_user_id, p_template_id, 0, v_mode);
  IF p_mode IS NULL OR p_mode NOT IN ('Edit', 'Test', 'Active') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  IF p_mode <> v_mode THEN
    IF v_mode = 'Edit' AND p_mode = 'Active' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_bad_mode_move';
    END IF;
    IF v_mode = 'Edit' AND p_mode = 'Test' THEN
      IF perm_active_level(p_user_id) <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_test_needs_admin';
      END IF;
      IF am_template_problem(p_template_id) IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_not_ready';
      END IF;
    END IF;
    IF p_mode = 'Edit' AND EXISTS (SELECT 1 FROM Games g WHERE g.automod_id = p_template_id AND g.status NOT IN ('Finished', 'Canceled')) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_games_running';
    END IF;
    UPDATE AM_template SET mode = p_mode WHERE id = p_template_id;
  END IF;
  COMMIT;
END
