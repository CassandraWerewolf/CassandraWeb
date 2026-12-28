-- stat_24: Fun Statistic 24, "Chat rooms by size (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_finished_games
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 24)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Every room with its messages. Chat in Finished games only (a sub-thread's
-- once its main game is: stat_finished_games), so nothing shows how busy a
-- running game's rooms are (decision 5.4 (a)). Before: Finished games only,
-- not their sub-threads.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_24`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 24, "Chat rooms by size (largest)".'
BEGIN
  CALL stat_header(24, 'Chat rooms by size (largest)',
    '[{"key":"game","label":"Game","kind":"game"},{"key":"chat","label":"Chat","kind":"text"},{"key":"messages","label":"Messages","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 24, ROW_NUMBER() OVER (ORDER BY COALESCE(m.messages, 0) DESC, r.id),
         JSON_OBJECT('game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'chat', r.name, 'messages', COALESCE(m.messages, 0))
    FROM Chat_rooms r
    JOIN stat_finished_games f ON f.id = r.game_id
    JOIN Games g ON g.id = r.game_id
    LEFT JOIN (SELECT room_id, COUNT(*) AS messages FROM Chat_messages GROUP BY room_id) m ON m.room_id = r.id;
END
