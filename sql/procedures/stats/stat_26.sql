-- stat_26: Fun Statistic 26, "Players by Average Messages Per Chat (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_chat_by_player
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 26)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Messages per room the person had a place in (their own or a seat's they
-- held), for people in more than 5 rooms. Chat in Finished games only (a
-- sub-thread's once its main game is: stat_finished_games), so nothing shows
-- how busy a running game's rooms are (decision 5.4 (a)).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_26`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 26, "Players by Average Messages Per Chat (largest)".'
BEGIN
  CALL stat_header(26, 'Players by Average Messages Per Chat (largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"messages","label":"Messages","kind":"int"},{"key":"average","label":"Average","kind":"decimal"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 26, ROW_NUMBER() OVER (ORDER BY CAST(c.messages AS DOUBLE) / c.rooms DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'messages', c.messages, 'average', ROUND(c.messages / c.rooms, 4))
    FROM stat_chat_by_player c
    JOIN Users u ON u.id = c.user_id
   WHERE c.rooms > 5;
END
