-- stat_32: Fun Statistic 32, "Games by Number of Chat Rooms (Largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_finished_games
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 32)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Chat in Finished games only (a sub-thread's once its main game is:
-- stat_finished_games), so nothing shows how busy a running game's rooms are
-- (decision 5.4 (a)).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_32`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 32, "Games by Number of Chat Rooms (Largest)".'
BEGIN
  CALL stat_header(32, 'Games by Number of Chat Rooms (Largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"rooms","label":"Rooms","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 32, ROW_NUMBER() OVER (ORDER BY x.rooms DESC, g.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'rooms', x.rooms)
    FROM (SELECT r.game_id, COUNT(*) AS rooms
            FROM Chat_rooms r JOIN stat_finished_games f ON f.id = r.game_id
           GROUP BY r.game_id) x
    JOIN Games g ON g.id = x.game_id;
END
