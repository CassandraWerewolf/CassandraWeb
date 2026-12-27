-- stat_header: record a Fun Statistic's title and columns.
--
-- Access: none
-- Called by: each stat_<id> (stat_1 to stat_41), first thing, inside
--   stats_refresh's transaction for that stat
-- Parameters: p_stat_id, p_title, p_columns (a JSON array of {key, label,
--   kind}; kind is player, game, int, decimal, percent, date or text)
-- Returns: nothing
-- Errors: none
--
-- A stat's first run creates its Stat_results row; later runs keep the row
-- (stats_refresh then sets its count and time) and take any new title or
-- columns, so changing a stat's file is all it takes.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_header`(
  IN p_stat_id smallint unsigned,
  IN p_title varchar(100),
  IN p_columns longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Record a Fun Statistic''s title and columns.'
BEGIN
  INSERT INTO Stat_results (stat_id, title, columns_json, row_count, refreshed_at, took_ms)
  VALUES (p_stat_id, p_title, p_columns, 0, SYSDATE(3), 0)
  ON DUPLICATE KEY UPDATE title = VALUES(title), columns_json = VALUES(columns_json);
END
