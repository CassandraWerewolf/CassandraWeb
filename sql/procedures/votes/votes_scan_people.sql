-- votes_scan_people: who may act in a game's posts, for the vote scanner:
-- its moderators and everyone who has held a seat.
--
-- Access: jobs
-- Called by: the jobs service's vote scan (server/src/jobs/votes.ts)
--   (inventory: bin/scan_posts_for_votes.pl)
-- Parameters: p_game_id
-- Returns: one row per moderator, then one per seat holder:
--   kind           'moderator' or 'holder'
--   seat_id        the seat (NULL for a moderator)
--   holder_number  1 for the player who signed up, 2 for the first replacement, …
--   is_current     1 when this holder holds the seat now
--   user_id, name  the person (their user name)
--   alias          the seat's alias (NULL when none)
--   death_phase, death_day   the seat's death fields, as stored
--   started_at     when this holder took the seat (NULL when not known)
--   signer_id      the user id of the seat's first holder
-- Ordered: moderators by user id; holders by the seat's first holder's user
-- id, then seat, then holder_number (the Perl read seats in that order).
-- Errors: none
--
-- The scanner decides who is living from death_phase and death_day, so the
-- old rule and its fix are both in TypeScript (src/jobs/votes.ts).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `votes_scan_people`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who may act in a game''s posts, for the vote scanner: its moderators and everyone who has held a seat.'
BEGIN
  SELECT x.kind, x.seat_id, x.holder_number, x.is_current, x.user_id, x.name, x.alias,
         x.death_phase, x.death_day, x.started_at, x.signer_id
    FROM (
      SELECT 'holder' AS kind, p.seat_id, p.holder_number,
             NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) AS is_current,
             u.id AS user_id, u.name, s.player_alias AS alias, s.death_phase, s.death_day, p.started_at,
             f.user_id AS signer_id, 1 AS part, f.user_id AS k1
        FROM Players p
        JOIN Seats s ON s.id = p.seat_id
        JOIN Users u ON u.id = p.user_id
        JOIN Players f ON f.seat_id = p.seat_id AND f.holder_number = 1
       WHERE p.game_id = p_game_id
      UNION ALL
      -- Typed NULLs: a bare NULL would turn the unsigned columns into decimals (text in Node).
      SELECT 'moderator', CAST(NULL AS UNSIGNED), CAST(NULL AS UNSIGNED), CAST(NULL AS SIGNED), u.id, u.name, NULL, NULL,
             CAST(NULL AS SIGNED), NULL, CAST(NULL AS UNSIGNED), 0, u.id
        FROM Moderators m JOIN Users u ON u.id = m.user_id
       WHERE m.game_id = p_game_id
    ) x
   ORDER BY x.part, x.k1, x.seat_id, x.holder_number;
END
