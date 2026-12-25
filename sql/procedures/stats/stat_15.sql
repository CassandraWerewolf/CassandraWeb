-- stat_15: Fun Statistic 15, "Players who have been Replacements (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 15)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Seats taken over: every holder after the first (the old Replacements
-- rows).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_15`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 15, "Players who have been Replacements (largest)".'
BEGIN
  CALL stat_header(15, 'Players who have been Replacements (largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"times","label":"Times as a Replacement","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 15, ROW_NUMBER() OVER (ORDER BY x.times DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'times', x.times)
    FROM (SELECT user_id, COUNT(*) AS times FROM Players WHERE holder_number > 1 GROUP BY user_id) x
    JOIN Users u ON u.id = x.user_id;
END
