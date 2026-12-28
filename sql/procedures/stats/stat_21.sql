-- stat_21: Fun Statistic 21, "Players by Posts per Day in a Game (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   reads the temporary table stat_posts_by_player_game
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 21)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- A player's posts in a game divided by its days (games that reached day 1).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_21`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 21, "Players by Posts per Day in a Game (Largest)".'
BEGIN
  CALL stat_header(21, 'Players by Posts per Day in a Game (Largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"game","label":"Game","kind":"game"},{"key":"perDay","label":"Posts per Day","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 21, ROW_NUMBER() OVER (ORDER BY CAST(x.posts AS DOUBLE) / g.day DESC, g.id, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'perDay', ROUND(x.posts / g.day, 4))
    FROM stat_posts_by_player_game x
    JOIN Users u ON u.id = x.user_id
    JOIN Games g ON g.id = x.game_id
   WHERE g.day > 0;
END
