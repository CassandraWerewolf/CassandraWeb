-- am_template_get: one automod template whole: its settings, rule set,
-- roles with their lists, the games made from it, and what the asker may do
-- (the facts; Node works out the flags: server/src/automod/templates.ts).
--
-- Access: player, staff, admin
-- Called by: GET /api/automod/templates/:id, GET …/:id/export
--   (inventory: werewolf/automod/template.php, edit_functions.php)
-- Parameters: p_user_id (the logged-in user), p_template_id (AM_template.id)
-- Returns: one row: id, owner_id, owner_name, name, description, players,
--   player_sets (the text, "7,1,1"), role_reveal, random_n0, priest,
--   random_tinker, random_whitehat (1 or 0 for the flags), ruleset, mode,
--   is_owner, is_admin (1 or 0), unfinished_games (games from it not
--   Finished or Canceled), problem (am_template_problem), roles (a JSON
--   array, by id: id, usedByGames, and am_role_write's fields), games (a
--   JSON array, newest first: id, number, title, threadId, status, winner)
-- Errors: not_allowed (no logged-in user); am_template_not_found
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_template_get`(
    IN p_user_id int unsigned, IN p_template_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'One automod template whole: its settings, rule set, roles with their lists, the games made from it, and what the asker may do (the facts; Node works out the flags: server/src/automod/templates.ts).'
BEGIN
  DECLARE v_level tinyint unsigned DEFAULT perm_active_level(p_user_id);
  IF v_level IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM AM_template WHERE id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_not_found';
  END IF;

  SELECT t.id, t.owner_id, u.name AS owner_name, t.name, t.description, t.num_players AS players, t.num_player_sets AS player_sets,
         t.role_reveal = 'yes' AS role_reveal, t.random_n0 = 'yes' AS random_n0, t.priest_type AS priest,
         t.random_tinker <> 0 AS random_tinker, t.random_whitehat <> 0 AS random_whitehat, t.ruleset, t.mode,
         t.owner_id = p_user_id AS is_owner, v_level = 1 AS is_admin,
         (SELECT COUNT(*) FROM Games g WHERE g.automod_id = t.id AND g.status NOT IN ('Finished', 'Canceled')) AS unfinished_games,
         am_template_problem(t.id) AS problem,
         am_roles_json(t.id) AS roles,
         JSON_EXTRACT(COALESCE((
           SELECT JSON_ARRAYAGG(JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id, 'status', g.status,
                                            'winner', NULLIF(g.winner, '')) ORDER BY g.id DESC)
             FROM Games g WHERE g.automod_id = t.id), '[]'), '$') AS games
    FROM AM_template t
    JOIN Users u ON u.id = t.owner_id
   WHERE t.id = p_template_id;
END
