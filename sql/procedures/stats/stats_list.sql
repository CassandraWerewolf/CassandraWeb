-- stats_list: the Fun Statistics to choose from.
--
-- Access: player, staff, admin
-- Called by: GET /api/stats (server/src/api/routes/stats.ts)
--   (inventory: werewolf/stats/index.php, its list of stats)
-- Parameters: none
-- Returns: one row per stat, by title (as the old list): id, title,
--   row_count, refreshed_at (when stats_refresh last worked it out)
-- Errors: none
--
-- Empty until the first stats_refresh.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stats_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The Fun Statistics to choose from.'
BEGIN
  SELECT r.stat_id AS id, r.title, r.row_count, r.refreshed_at
    FROM Stat_results r
   ORDER BY r.title, r.stat_id;
END
