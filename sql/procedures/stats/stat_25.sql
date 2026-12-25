-- stat_25: Fun Statistic 25, "Players by Chat Messages (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_chat_by_player
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 25)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- The messages each person typed. Chat in Finished games only (a sub-
-- thread's once its main game is: stat_finished_games), so nothing shows how
-- busy a running game's rooms are (decision 5.4 (a)).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_25`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 25, "Players by Chat Messages (largest)".'
BEGIN
  CALL stat_header(25, 'Players by Chat Messages (largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"messages","label":"Messages","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 25, ROW_NUMBER() OVER (ORDER BY c.messages DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'messages', c.messages)
    FROM stat_chat_by_player c
    JOIN Users u ON u.id = c.user_id;
END
