-- stat_16: Fun Statistic 16, "Players who have been Replaced (largest)".
--
-- Access: none
-- Called by: stats_refresh, inside its transaction for this stat
--   (inventory: werewolf/stats/index.php, Stats row 16)
-- Parameters: none
-- Returns: nothing; writes the stat's title and columns (stat_header) and
--   its rows in order (Stat_rows; stats_refresh has deleted the old ones)
-- Errors: none
--
-- Seats handed on: every holder who has a later holder.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stat_16`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Fun Statistic 16, "Players who have been Replaced (largest)".'
BEGIN
  CALL stat_header(16, 'Players who have been Replaced (largest)',
    '[{"key":"player","label":"Player","kind":"player"},{"key":"times","label":"Times Replaced","kind":"int"}]');
  INSERT INTO Stat_rows (stat_id, pos, data)
  SELECT 16, ROW_NUMBER() OVER (ORDER BY x.times DESC, u.name, u.id),
         JSON_OBJECT('player', JSON_OBJECT('id', u.id, 'name', u.name), 'times', x.times)
    FROM (SELECT p.user_id, COUNT(*) AS times
            FROM Players p
           WHERE EXISTS (SELECT 1 FROM Players l WHERE l.seat_id = p.seat_id AND l.holder_number > p.holder_number)
           GROUP BY p.user_id) x
    JOIN Users u ON u.id = x.user_id;
END
