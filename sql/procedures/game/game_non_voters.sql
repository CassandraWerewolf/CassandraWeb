-- game_non_voters: who wasn't voting, for each day the game has votes.
--
-- Access: player, staff, admin, jobs
-- Called by: GET /api/games/:id/votes (server/src/api/routes/game.ts); the
--   tally (server/src/votes/tally.ts, the jobs service's tally post)
--   (inventory: function get_non_voters)
-- Parameters: p_game_id
-- Returns: one row per day and person, by day then name: day, user_id,
--   name (game_vote_name)
-- Errors: none
--
-- The old rule: each seat's current holder, unless the seat died before
-- that day (death_day earlier than it), who has no vote standing in the
-- tally that day (a Tally row not unvoted). The days: those with votes or
-- tally rows.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_non_voters`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who wasn''t voting, for each day the game has votes.'
BEGIN
  SELECT x.day, x.user_id, x.name
    FROM (
      SELECT d.day, p.user_id, game_vote_name(p_game_id, p.user_id) AS name
        FROM (SELECT v.day FROM Votes v WHERE v.game_id = p_game_id
              UNION SELECT t.day FROM Tally t WHERE t.game_id = p_game_id) d
        JOIN Seats s ON s.game_id = p_game_id AND (s.death_day IS NULL OR s.death_day >= d.day)
        JOIN Players p ON p.seat_id = s.id
       WHERE NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
         AND NOT EXISTS (SELECT 1 FROM Tally t WHERE t.game_id = p_game_id AND t.day = d.day
                            AND t.voter = p.user_id AND t.unvote = 0)
       GROUP BY d.day, p.user_id
    ) x
   ORDER BY x.day, x.name, x.user_id;
END
