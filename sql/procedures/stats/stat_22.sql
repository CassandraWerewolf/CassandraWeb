-- stat_22: Fun Statistic 22, "Games by Posts per Day (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 22)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- A game's posts divided by its days (games that reached day 1).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_22`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 22, "Games by Posts per Day (Largest)".'
BEGIN
  CALL stat_header(22, 'Games by Posts per Day (Largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"perDay","label":"Posts per Day","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 22, ROW_NUMBER() OVER (ORDER BY CAST(x.posts AS DOUBLE) / g.day DESC, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'perDay', ROUND(x.posts / g.day, 4))
    FROM (SELECT game_id, CAST(SUM(posts) AS SIGNED) AS posts FROM stat_posts_by_player_game GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id
   WHERE g.day > 0;
END
