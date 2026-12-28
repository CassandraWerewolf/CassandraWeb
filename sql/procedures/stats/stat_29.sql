-- stat_29: Fun Statistic 29, "Games by Average Posts per Player per Day (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 29)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Posts per player (Players_all) per day, in games that reached day 1.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_29`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 29, "Games by Average Posts per Player per Day (largest)".'
BEGIN
  CALL stat_header(29, 'Games by Average Posts per Player per Day (largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"posts","label":"Posts","kind":"int"},{"key":"players","label":"Players","kind":"int"},{"key":"average","label":"Avg Posts/Player/Day","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 29, ROW_NUMBER() OVER (ORDER BY CAST(x.posts AS DOUBLE) / pc.players / g.day DESC, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'posts', x.posts, 'players', pc.players, 'average', ROUND(x.posts / pc.players / g.day, 4))
    FROM (SELECT game_id, CAST(SUM(posts) AS SIGNED) AS posts FROM stat_posts_by_player_game GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id
    JOIN (SELECT game_id, COUNT(*) AS players FROM Players_all GROUP BY game_id) pc ON pc.game_id = x.game_id
   WHERE g.day > 0;
END
