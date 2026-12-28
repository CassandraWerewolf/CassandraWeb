-- stat_1: Fun Statistic 1, "Games by Number of Posts (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 1)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Every game's collected posts.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_1`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 1, "Games by Number of Posts (Largest)".'
BEGIN
  CALL stat_header(1, 'Games by Number of Posts (Largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"posts","label":"Posts","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 1, ROW_NUMBER() OVER (ORDER BY x.posts DESC, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'posts', x.posts)
    FROM (SELECT game_id, CAST(SUM(posts) AS SIGNED) AS posts FROM stat_posts_by_player_game GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id;
END
