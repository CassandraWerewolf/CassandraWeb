-- front_games: the front page's running and recently ended games, in three panels.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/front (server/src/api/routes/games.ts)
--   (inventory: werewolf/src/Games/Games.php get_games_in_fast_progress,
--   get_games_in_standard_progress, get_games_recently_ended)
-- Parameters: none
-- Returns: one row per game, ordered by panel, then the panel's own order:
--   panel        'fast' (In Progress, Fast), 'standard' (In Progress,
--                Standard) or 'ended' (the 10 most recently Finished)
--   id, number, thread_id, title, complex, phase, day
--   lynch_time, na_deadline      time (Standard games' dusk and dawn)
--   day_length, night_length     time (Fast games' phase lengths)
--   moderators   JSON array of {id, name}, by name; NULL when none
--   winner       'Good', 'Evil' or 'Other' for an ended game; '' when none
-- Errors: none
--
-- The same games and order as the old front page: only games with a number;
-- running games by start date, then number; ended games by end date, latest
-- first. Games with the same sort values come in id order.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `front_games`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The front page''s running and recently ended games, in three panels.'
BEGIN
  SELECT p.panel, g.id, g.number, g.thread_id, g.title, g.complex, g.phase, g.`day`,
         g.lynch_time, g.na_deadline, g.day_length, g.night_length,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
            FROM Moderators m JOIN Users u ON u.id = m.user_id
           WHERE m.game_id = g.id) AS moderators,
         g.winner
    FROM (
      SELECT IF(deadline_speed = 'Fast', 'fast', 'standard') AS panel, id, 0 AS ended_rank
        FROM Games
       WHERE status = 'In Progress' AND number IS NOT NULL
      UNION ALL
      SELECT 'ended', e.id, e.ended_rank
        FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY end_date DESC, id DESC) AS ended_rank
                FROM Games
               WHERE status = 'Finished' AND number IS NOT NULL) e
       WHERE e.ended_rank <= 10
    ) p
    JOIN Games g ON g.id = p.id
   ORDER BY FIELD(p.panel, 'fast', 'standard', 'ended'),
            CASE WHEN p.panel <> 'ended' THEN g.start_date END,
            CASE WHEN p.panel <> 'ended' THEN g.number END,
            p.ended_rank,
            g.id;
END
