-- tally_game: a game's tally settings, and what Cassandra's tally post says
-- besides the tally lines.
--
-- Access: guest, player, staff, admin, jobs
-- Called by: GET /api/games/:id/tally and GET /api/games/mine (the tie-breaker);
--   the jobs service's tally post (server/src/votes/tallyData.ts)
--   (inventory: bin/get_tally.pl)
-- Parameters: p_game_id
-- Returns: one row (none for an unknown game):
--   day, phase, auto_vt ('No', 'lhv' or 'lhlv'), updated_tally (1: a post is due)
--   thread_id             the BGG thread
--   lynch_time, na_deadline   the day kill time and the night action deadline
--                         (BGG time, "HH:MM:SS"), NULL when not set
--   living, seats         living players and players, for "Player (living/seats)"
--   not_voting            JSON: [{id, name}] who isn't voting on the current
--                         day, by name (game_non_voters' rule, for one day
--                         even with no votes yet)
-- Errors: none
--
-- As the Perl: the current holder of each seat, a seat counting as living
-- when its death phase is empty or 'Alive'. Nothing here is private: the
-- game page shows it all.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `tally_game`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s tally settings, and what Cassandra''s tally post says besides the tally lines.'
BEGIN
  DECLARE v_day int;
  SET v_day = (SELECT g.day FROM Games g WHERE g.id = p_game_id);

  SELECT g.day, g.phase, g.auto_vt, g.updated_tally, g.thread_id, g.lynch_time, g.na_deadline,
         (SELECT COUNT(CASE WHEN COALESCE(h.death_phase, '') IN ('', 'Alive') THEN 1 END)
            FROM (SELECT DISTINCT p.user_id, s.death_phase, s.death_day, s.player_alias
                    FROM Players p JOIN Seats s ON s.id = p.seat_id
                   WHERE p.game_id = p_game_id
                     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) h) AS living,
         (SELECT COUNT(*)
            FROM (SELECT DISTINCT p.user_id, s.death_phase, s.death_day, s.player_alias
                    FROM Players p JOIN Seats s ON s.id = p.seat_id
                   WHERE p.game_id = p_game_id
                     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) h) AS seats,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', n.user_id, 'name', n.name) ORDER BY n.name, n.user_id), '[]')
            FROM (SELECT p.user_id, game_vote_name(p_game_id, p.user_id) AS name
                    FROM Seats s JOIN Players p ON p.seat_id = s.id
                   WHERE s.game_id = p_game_id AND (s.death_day IS NULL OR s.death_day >= v_day)
                     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
                     AND NOT EXISTS (SELECT 1 FROM Tally t WHERE t.game_id = p_game_id AND t.day = v_day
                                        AND t.voter = p.user_id AND t.unvote = 0)
                   GROUP BY p.user_id) n) AS not_voting
    FROM Games g
   WHERE g.id = p_game_id;
END
