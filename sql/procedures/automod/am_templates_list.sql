-- am_templates_list: every automod template, for the templates page.
--
-- Access: player, staff, admin
-- Called by: GET /api/automod/templates (inventory: werewolf/automod/index.php)
-- Parameters: p_user_id (the logged-in user)
-- Returns: one row per template, by id: id, name, owner_id, owner_name,
--   players, mode, games (games made from it)
-- Errors: not_allowed (no logged-in user)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_templates_list`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every automod template, for the templates page.'
BEGIN
  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT t.id, t.name, t.owner_id, u.name AS owner_name, t.num_players AS players, t.mode,
         (SELECT COUNT(*) FROM Games g WHERE g.automod_id = t.id) AS games
    FROM AM_template t
    JOIN Users u ON u.id = t.owner_id
   ORDER BY t.id;
END
