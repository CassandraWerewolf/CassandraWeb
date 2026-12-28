-- stat_34: Fun Statistic 34, "Players by Evil Win Percentage Weighted By Experience".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_results_by_player
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 34)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Win rate on the Evil team weighted by experience: 1 - (1 - won/played) ^
-- log10(played), for players with at least 5 games won or lost there. A
-- player with no wins shows 0 (before: empty).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_34`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 34, "Players by Evil Win Percentage Weighted By Experience".'
BEGIN
  CALL stat_header(34, 'Players by Evil Win Percentage Weighted By Experience',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"wins","label":"Wins","kind":"int"},{"key":"percentage","label":"Percent","kind":"percent"},{"key":"rating","label":"Rating","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 34, ROW_NUMBER() OVER (ORDER BY 1 - POW(1 - CAST(x.wins AS DOUBLE) / x.total, LOG10(x.total)) DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'wins', x.wins, 'percentage', ROUND(100 * x.wins / x.total, 4),
         'rating', ROUND(1 - POW(1 - CAST(x.wins AS DOUBLE) / x.total, LOG10(x.total)), 4))
    FROM (SELECT user_id, SUM(side = 'Evil' AND result = 'Won') AS wins,
                 SUM(side = 'Evil' AND result IN ('Won', 'Lost')) AS total
            FROM stat_results_by_player GROUP BY user_id) x
    JOIN Users u ON u.id = x.user_id
   WHERE x.total >= 5;
END
