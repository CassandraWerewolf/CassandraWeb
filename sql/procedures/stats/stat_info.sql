-- stat_info: one Fun Statistic's title and columns.
--
-- Access: player, staff, admin
-- Called by: GET /api/stats/:id (server/src/api/routes/stats.ts), before
--   stat_rows
--   (inventory: rpc:get_stat)
-- Parameters: p_stat_id
-- Returns: one row: id, title, columns (JSON: key, label, kind), row_count,
--   refreshed_at
-- Errors: stat_not_found (no such stat, or not worked out yet)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_info`(IN p_stat_id smallint unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'One Fun Statistic''s title and columns.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Stat_results WHERE stat_id = p_stat_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'stat_not_found';
  END IF;
  SELECT r.stat_id AS id, r.title, r.columns_json AS columns, r.row_count, r.refreshed_at
    FROM Stat_results r
   WHERE r.stat_id = p_stat_id;
END
