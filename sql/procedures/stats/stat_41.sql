-- stat_41: Fun Statistic 41, "Players by Games Played in the Last 6 Months (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 41)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Players in more than 5 games that ended in the last 183 days (Players_all:
-- replaced players too); the last game's end date (US Central).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_41`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 41, "Players by Games Played in the Last 6 Months (largest)".'
BEGIN
  CALL stat_header(41, 'Players by Games Played in the Last 6 Months (largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"games","label":"Games","kind":"int"},{"key":"lastGame","label":"Last Game","kind":"date"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 41, ROW_NUMBER() OVER (ORDER BY x.games DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'games', x.games, 'lastGame', DATE_FORMAT(x.last_game, '%Y-%m-%d'))
    FROM (SELECT pa.user_id, COUNT(*) AS games, MAX(g.end_date) AS last_game
            FROM Players_all pa
            JOIN Games g ON g.id = pa.game_id
           WHERE DATEDIFF(NOW(), g.end_date) < 183
           GROUP BY pa.user_id
          HAVING games > 5) x
    JOIN Users u ON u.id = x.user_id;
END
