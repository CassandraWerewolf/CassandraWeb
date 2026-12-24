-- front_counts: the game counts at the top of the front page.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/front (server/src/api/routes/games.ts)
--   (inventory: werewolf/src/Games/Games.php get_stats)
-- Parameters: none
-- Returns: one row: all_games, evil_wins, good_wins, other_wins, in_progress
-- Errors: none
--
-- The old counts: finished games with a number (number <> 0), each winner
-- among all finished games, running games with a number; all = finished +
-- running. Fixed on purpose: the old page put the good wins under "Won by
-- Evil" and the evil wins under "Won by Good" (it read the columns in the
-- wrong order); its links listed the right games.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `front_counts`()
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT c.finished + c.in_progress AS all_games, c.evil_wins, c.good_wins, c.other_wins, c.in_progress
    FROM (SELECT COALESCE(SUM(status = 'Finished' AND number <> 0), 0) AS finished,
                 COALESCE(SUM(status = 'Finished' AND winner = 'Evil'), 0) AS evil_wins,
                 COALESCE(SUM(status = 'Finished' AND winner = 'Good'), 0) AS good_wins,
                 COALESCE(SUM(status = 'Finished' AND winner = 'Other'), 0) AS other_wins,
                 COALESCE(SUM(status = 'In Progress' AND number <> 0), 0) AS in_progress
            FROM Games) c;
END
