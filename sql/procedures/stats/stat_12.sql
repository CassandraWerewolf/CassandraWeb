-- stat_12: Fun Statistic 12, "Players by Times as Werewolf (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 12)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Seats with role 2 (Werewolf) in Finished games, for every holder of the
-- seat (replaced players too, as before). The old query sorted by a constant
-- (its ORDER BY named the column in quotes), so its rows came in no order.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_12`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 12, "Players by Times as Werewolf (Largest)".'
BEGIN
  CALL stat_header(12, 'Players by Times as Werewolf (Largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"times","label":"Times as Werewolf","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 12, ROW_NUMBER() OVER (ORDER BY x.times DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'times', x.times)
    FROM (SELECT p.user_id, COUNT(*) AS times
            FROM Players p
            JOIN Seats s ON s.id = p.seat_id
            JOIN Games g ON g.id = p.game_id
           WHERE s.role_id = 2 AND g.status = 'Finished'
           GROUP BY p.user_id) x
    JOIN Users u ON u.id = x.user_id;
END
