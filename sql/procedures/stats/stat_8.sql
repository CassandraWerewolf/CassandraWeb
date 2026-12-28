-- stat_8: Fun Statistic 8, "Players by Posts (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 8)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Each player's collected posts in all games.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_8`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 8, "Players by Posts (Largest)".'
BEGIN
  CALL stat_header(8, 'Players by Posts (Largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"posts","label":"Posts","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 8, ROW_NUMBER() OVER (ORDER BY x.posts DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'posts', x.posts)
    FROM (SELECT user_id, CAST(SUM(posts) AS SIGNED) AS posts FROM stat_posts_by_player_game GROUP BY user_id) x
    JOIN Users u ON u.id = x.user_id;
END
