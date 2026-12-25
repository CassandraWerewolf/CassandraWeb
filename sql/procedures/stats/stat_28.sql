-- stat_28: Fun Statistic 28, "Players who have never been replaced by Games Played (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 28)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- The games-played ranks (Users_game_ranks) of players who never handed a
-- seat on.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_28`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 28, "Players who have never been replaced by Games Played (Largest)".'
BEGIN
  CALL stat_header(28, 'Players who have never been replaced by Games Played (Largest)',
    '[{"key":"rank","label":"Rank","kind":"int"},{"key":"player","label":"Player","kind":"player"},{"key":"gamesPlayed","label":"Games Played","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 28, ROW_NUMBER() OVER (ORDER BY r.`rank`, r.name, r.user_id),
         JSON_OBJECT('rank', r.`rank`, 'player', JSON_OBJECT('id', u.id, 'name', u.name), 'gamesPlayed', r.games_played)
    FROM Users_game_ranks r
    JOIN Users u ON u.id = r.user_id
   WHERE NOT EXISTS (SELECT 1 FROM Players p
                      JOIN Players l ON l.seat_id = p.seat_id AND l.holder_number > p.holder_number
                     WHERE p.user_id = r.user_id);
END
