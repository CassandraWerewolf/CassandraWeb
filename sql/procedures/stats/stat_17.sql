-- stat_17: Fun Statistic 17, "Games by Average Posts per Player (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 17)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Posts per player (Players_all) in each game with posts and players.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_17`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 17, "Games by Average Posts per Player (largest)".'
BEGIN
  CALL stat_header(17, 'Games by Average Posts per Player (largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"posts","label":"Posts","kind":"int"},{"key":"players","label":"Players","kind":"int"},{"key":"average","label":"Avg Posts/Player","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 17, ROW_NUMBER() OVER (ORDER BY CAST(x.posts AS DOUBLE) / pc.players DESC, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'posts', x.posts, 'players', pc.players, 'average', ROUND(x.posts / pc.players, 4))
    FROM (SELECT game_id, CAST(SUM(posts) AS SIGNED) AS posts FROM stat_posts_by_player_game GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id
    JOIN (SELECT game_id, COUNT(*) AS players FROM Players_all GROUP BY game_id) pc ON pc.game_id = x.game_id;
END
