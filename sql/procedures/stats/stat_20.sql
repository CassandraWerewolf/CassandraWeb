-- stat_20: Fun Statistic 20, "Players by Games Night Killed Percentage [5 min] (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 20)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Seats that died by night, counted for the player holding the seat then
-- (the last holder), out of the games they played (Users_game_totals), for
-- players killed at least 5 times. Before: counted for the seat's first
-- player, only above 5, and in no order (it sorted by a constant).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_20`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 20, "Players by Games Night Killed Percentage [5 min] (Largest)".'
BEGIN
  CALL stat_header(20, 'Players by Games Night Killed Percentage [5 min] (Largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"killed","label":"Night Killed","kind":"int"},{"key":"percentage","label":"Percentage","kind":"percent"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 20, ROW_NUMBER() OVER (ORDER BY CAST(x.killed AS DOUBLE) / t.games_played DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'killed', x.killed, 'percentage', ROUND(100 * x.killed / t.games_played, 4))
    FROM (SELECT p.user_id, COUNT(*) AS killed
            FROM Seats s
            JOIN Players p ON p.seat_id = s.id
           WHERE s.death_phase = 'Night'
             AND NOT EXISTS (SELECT 1 FROM Players l WHERE l.seat_id = p.seat_id AND l.holder_number > p.holder_number)
           GROUP BY p.user_id) x
    JOIN Users_game_totals t ON t.user_id = x.user_id
    JOIN Users u ON u.id = x.user_id
   WHERE x.killed >= 5;
END
