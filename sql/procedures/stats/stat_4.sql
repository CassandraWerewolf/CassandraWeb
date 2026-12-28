-- stat_4: Fun Statistic 4, "Games by Number of Posts (Smallest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 4)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Numbered games with at least one collected post.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_4`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 4, "Games by Number of Posts (Smallest)".'
BEGIN
  CALL stat_header(4, 'Games by Number of Posts (Smallest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"posts","label":"Posts","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 4, ROW_NUMBER() OVER (ORDER BY x.posts, g.number, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'posts', x.posts)
    FROM (SELECT game_id, CAST(SUM(posts) AS SIGNED) AS posts FROM stat_posts_by_player_game GROUP BY game_id) x
    JOIN Games g ON g.id = x.game_id
   WHERE g.number > 0;
END
