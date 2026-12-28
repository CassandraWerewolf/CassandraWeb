-- stat_39: Fun Statistic 39, "Players by Votes in a Game on one day".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat;
--   reads the temporary table stat_finished_games
--   that stats_refresh fills
--   (inventory: werewolf/stats/index.php, Stats row 39)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- The votes on a player on one day of a game. Day-kill votes counted from
-- the tally (unvotes left out). A running game whose aliases are private is
-- left out until it is Finished: the tally shows its aliases, and a vote
-- count next to a real name would say who each alias is. Before: a day where
-- every vote was taken back showed 0.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_39`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 39, "Players by Votes in a Game on one day".'
BEGIN
  CALL stat_header(39, 'Players by Votes in a Game on one day',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"game","label":"Game","kind":"game"},{"key":"day","label":"Day","kind":"int"},{"key":"votes","label":"Votes","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 39, ROW_NUMBER() OVER (ORDER BY x.votes DESC, g.id, x.day, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'game', JSON_OBJECT('id', g.id, 'number', g.number, 'title', g.title, 'threadId', g.thread_id), 'day', x.day, 'votes', x.votes)
    FROM (SELECT t.game_id, t.day, t.votee, COUNT(*) AS votes
            FROM Tally t
            JOIN Games tg ON tg.id = t.game_id
            LEFT JOIN stat_finished_games f ON f.id = t.game_id
           WHERE t.votee IS NOT NULL AND t.unvote = 0
             AND (tg.alias_display <> 'Private' OR f.id IS NOT NULL)
           GROUP BY t.game_id, t.day, t.votee) x
    JOIN Users u ON u.id = x.votee
    JOIN Games g ON g.id = x.game_id;
END
