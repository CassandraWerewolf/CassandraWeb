-- stat_37: Fun Statistic 37, "Players by Percent Day Killed While Good [10 good min] (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 37)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Good seats held in Finished games, and how many of them were day killed
-- while the player held them (the last holder), for players on the Good team
-- at least 10 times. Before: titled "Mislynched", a death counted for every
-- holder of the seat, shown as a fraction, and in no order (it sorted by a
-- constant).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_37`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 37, "Players by Percent Day Killed While Good [10 good min] (largest)".'
BEGIN
  CALL stat_header(37, 'Players by Percent Day Killed While Good [10 good min] (largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"good","label":"Times as Good","kind":"int"},{"key":"killed","label":"Times Day Killed","kind":"int"},{"key":"percentage","label":"Percentage","kind":"percent"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 37, ROW_NUMBER() OVER (ORDER BY CAST(x.killed AS DOUBLE) / x.good DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'good', x.good, 'killed', x.killed, 'percentage', ROUND(100 * x.killed / x.good, 4))
    FROM (SELECT p.user_id, COUNT(*) AS good,
                 SUM(s.death_phase <=> 'Day' AND NOT EXISTS (SELECT 1 FROM Players l WHERE l.seat_id = p.seat_id AND l.holder_number > p.holder_number)) AS killed
            FROM Players p
            JOIN Seats s ON s.id = p.seat_id
            JOIN Games g ON g.id = p.game_id
           WHERE s.side = 'Good' AND g.status = 'Finished'
           GROUP BY p.user_id) x
    JOIN Users u ON u.id = x.user_id
   WHERE x.good >= 10;
END
