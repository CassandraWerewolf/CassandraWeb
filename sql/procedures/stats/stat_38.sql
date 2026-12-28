-- stat_38: Fun Statistic 38, "Players by Inherent Goodness (best)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_results_by_player
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 38)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- (Good games won + Evil games lost) out of all games won or lost, as a
-- percentage, for players with more than 5 on each team.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_38`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 38, "Players by Inherent Goodness (best)".'
BEGIN
  CALL stat_header(38, 'Players by Inherent Goodness (best)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"goodness","label":"Goodness","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 38, ROW_NUMBER() OVER (ORDER BY CAST(x.good_won + x.evil - x.evil_won AS DOUBLE) / (x.good + x.evil) DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'goodness', ROUND(100 * (x.good_won + x.evil - x.evil_won) / (x.good + x.evil), 4))
    FROM (SELECT user_id,
                 SUM(side = 'Good' AND result IN ('Won', 'Lost')) AS good,
                 SUM(side = 'Evil' AND result IN ('Won', 'Lost')) AS evil,
                 SUM(side = 'Good' AND result = 'Won') AS good_won,
                 SUM(side = 'Evil' AND result = 'Won') AS evil_won
            FROM stat_results_by_player GROUP BY user_id) x
    JOIN Users u ON u.id = x.user_id
   WHERE x.good > 5 AND x.evil > 5;
END
