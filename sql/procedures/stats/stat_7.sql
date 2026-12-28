-- stat_7: Fun Statistic 7, "Moderators by Games Moderated (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 7)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- The ranks of GET /api/ranks (view Users_modded_ranks).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_7`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 7, "Moderators by Games Moderated (Largest)".'
BEGIN
  CALL stat_header(7, 'Moderators by Games Moderated (Largest)',
    '[{"key":"rank","label":"Rank","kind":"int"},{"key":"moderator","label":"Moderator","kind":"player"},{"key":"gamesModerated","label":"Games Moderated","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 7, ROW_NUMBER() OVER (ORDER BY r.`rank`, r.name, r.user_id),
         JSON_OBJECT('rank', r.`rank`, 'moderator', JSON_OBJECT('id', u.id, 'name', u.name), 'gamesModerated', r.games_moderated)
    FROM Users_modded_ranks r
    JOIN Users u ON u.id = r.user_id;
END
