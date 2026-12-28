-- stat_31: Fun Statistic 31, "Games by Average Votes per Player per Day (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 31)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Valid votes per player (Players_all) per day, in games that reached day 1.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_31`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 31, "Games by Average Votes per Player per Day (largest)".'
BEGIN
  CALL stat_header(31, 'Games by Average Votes per Player per Day (largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"votes","label":"Votes","kind":"int"},{"key":"players","label":"Players","kind":"int"},{"key":"average","label":"Avg Votes/Player/Day","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 31, ROW_NUMBER() OVER (ORDER BY CAST(x.votes AS DOUBLE) / pc.players / g.day DESC, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'votes', x.votes, 'players', pc.players, 'average', ROUND(x.votes / pc.players / g.day, 4))
    FROM (SELECT game_id, COUNT(*) AS votes FROM Votes WHERE valid = 1 AND type = 'vote' GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id
    JOIN (SELECT game_id, COUNT(*) AS players FROM Players_all GROUP BY game_id) pc ON pc.game_id = x.game_id
   WHERE g.day > 0;
END
