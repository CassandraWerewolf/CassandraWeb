-- stat_9: Fun Statistic 9, "Players by Games Won Percentage [5 won min] (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_results_by_player
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 9)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Games Won out of games won or lost, for players with at least 5; from
-- stat_results_by_player (the old view Users_result_count).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_9`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 9, "Players by Games Won Percentage [5 won min] (Largest)".'
BEGIN
  CALL stat_header(9, 'Players by Games Won Percentage [5 won min] (Largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"games","label":"Games Won","kind":"int"},{"key":"percentage","label":"Percentage","kind":"percent"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 9, ROW_NUMBER() OVER (ORDER BY CAST(x.games AS DOUBLE) / x.total DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'games', x.games, 'percentage', ROUND(100 * x.games / x.total, 4))
    FROM (SELECT user_id, SUM(result = 'Won') AS games, SUM(result IN ('Won', 'Lost')) AS total
            FROM stat_results_by_player GROUP BY user_id) x
    JOIN Users u ON u.id = x.user_id
   WHERE x.games >= 5;
END
