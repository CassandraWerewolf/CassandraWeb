-- stat_6: Fun Statistic 6, "Players by Games Played (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 6)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- The ranks of GET /api/ranks (view Users_game_ranks).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_6`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 6, "Players by Games Played (Largest)".'
BEGIN
  CALL stat_header(6, 'Players by Games Played (Largest)',
    '[{"key":"rank","label":"Rank","kind":"int"},{"key":"player","label":"Player","kind":"player"},{"key":"gamesPlayed","label":"Games Played","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 6, ROW_NUMBER() OVER (ORDER BY r.`rank`, r.name, r.user_id),
         JSON_OBJECT('rank', r.`rank`, 'player', JSON_OBJECT('id', u.id, 'name', u.name), 'gamesPlayed', r.games_played)
    FROM Users_game_ranks r
    JOIN Users u ON u.id = r.user_id;
END
