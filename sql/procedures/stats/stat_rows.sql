-- stat_rows: the first rows of one Fun Statistic, in order.
--
-- Access: player, staff, admin
-- Called by: GET /api/stats/:id?top= (server/src/api/routes/stats.ts)
--   (inventory: rpc:get_stat)
-- Parameters: p_stat_id, p_top (how many rows: 10, 25 or 50; NULL for all)
-- Returns: one row per stat row: pos (1 for the first), data (a JSON object
--   keyed by the stat's column keys: players as {id, name}, games as {id,
--   number, title, threadId})
-- Errors: none (an unknown stat has no rows; stat_info refuses it first)
--
-- A primary-key range read: the work was done by stats_refresh.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_rows`(
  IN p_stat_id smallint unsigned,
  IN p_top int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The first rows of one Fun Statistic, in order.'
BEGIN
  SELECT r.pos, r.data
    FROM Stat_rows r
   WHERE r.stat_id = p_stat_id AND (p_top IS NULL OR r.pos <= p_top)
   ORDER BY r.pos;
END
