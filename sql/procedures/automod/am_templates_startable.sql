-- am_templates_startable: the automod templates you may start a game from,
-- for the new-game form.
--
-- Access: player, staff, admin
-- Called by: GET /api/automod/start (inventory: werewolf/automod/new.php,
--   its template list)
-- Parameters: p_user_id (the logged-in user)
-- Returns: one row per template, by name: id, name, owner_name, players
--   (AM_template.num_players), mode (Test or Active), description (HTML)
-- Errors: not_allowed (no logged-in user, or a blocked one)
--
-- Anyone logged in may start an Active template, or a Test template of
-- their own; a level 1 admin may start any Test or Active template (as the
-- old page listed them). am_game_create checks the same again.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_templates_startable`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The automod templates you may start a game from, for the new-game form.'
BEGIN
  DECLARE v_level tinyint unsigned;
  SET v_level = perm_active_level(p_user_id);
  IF v_level IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT t.id, t.name, u.name AS owner_name, t.num_players AS players, t.mode, t.description
    FROM AM_template t
    JOIN Users u ON u.id = t.owner_id
   WHERE t.mode = 'Active' OR (t.mode = 'Test' AND (t.owner_id = p_user_id OR v_level = 1))
   ORDER BY t.name, t.id;
END
