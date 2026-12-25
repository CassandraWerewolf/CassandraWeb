-- stat_3: Fun Statistic 3, "Games by Number of Players (Smallest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 3)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Numbered games; players as Players_all counts them (replaced players too).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_3`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 3, "Games by Number of Players (Smallest)".'
BEGIN
  CALL stat_header(3, 'Games by Number of Players (Smallest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"players","label":"Players","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 3, ROW_NUMBER() OVER (ORDER BY x.players, g.number, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'players', x.players)
    FROM (SELECT game_id, COUNT(*) AS players FROM Players_all GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id
   WHERE g.number > 0;
END
