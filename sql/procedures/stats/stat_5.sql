-- stat_5: Fun Statistic 5, "Players by Post in a Game (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 5)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Each player's posts in each game.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_5`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 5, "Players by Post in a Game (Largest)".'
BEGIN
  CALL stat_header(5, 'Players by Post in a Game (Largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"game","label":"Game","kind":"game"},{"key":"posts","label":"Posts","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 5, ROW_NUMBER() OVER (ORDER BY x.posts DESC, g.id, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'posts', x.posts)
    FROM stat_posts_by_player_game x
    JOIN Users u ON u.id = x.user_id
    JOIN Games g ON g.id = x.game_id;
END
