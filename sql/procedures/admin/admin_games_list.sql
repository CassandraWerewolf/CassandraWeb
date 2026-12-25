-- admin_games_list: every game's id, number and title (the admins' lookup list).
--
-- Access: admin
-- Called by: GET /api/admin/games (server/src/api/routes/admin.ts)
--   (inventory: werewolf/admin/game_ids.php)
-- Parameters: none
-- Returns: one row per game, by id: id, number (NULL before it starts),
--   title, status, thread_id, start_date, end_date
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_games_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every game''s id, number and title (the admins'' lookup list).'
BEGIN
  SELECT g.id, g.number, g.title, g.status, g.thread_id, g.start_date, g.end_date
    FROM Games g
   ORDER BY g.id;
END
