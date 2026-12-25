-- games_signups: the front page's sign-up lists, in three panels.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/front (inventory: werewolf/index.php and
--   werewolf/src/Games/Games.php games_in_fast_signup,
--   games_in_standard_signup_as_date, games_in_standard_signup_as_swf)
-- Parameters: none
-- Returns: one row per game, ordered by panel, then the panel's own order:
--   panel           'fast', 'standard' (has a start date) or 'swf' (starts when full)
--   id, thread_id, title, complex, swf
--   start_date      datetime
--   lynch_time, na_deadline      time (standard games' deadlines)
--   day_length, night_length     time (fast games' phase lengths)
--   automod         1 for an automod game
--   num_players, max_players
--   moderators      JSON array of {id, name}, by name; NULL when none
-- Errors: none
--
-- The same games and order as the old front page:
--   fast      Fast games with a moderator that are automod, or start when full
--             and aren't stale, or start within 500 days and not more than 3
--             days ago. Starts-when-full first, then by start date.
--   standard  Standard games that don't start when full, with a moderator,
--             that are automod or start within that window. By start date.
--   swf       Standard games that start when full and aren't stale (with or
--             without a moderator). Not yet full first, then fewest players
--             needed, then fullest.
-- Games with the same sort values come in id order (the old lists left that
-- order to the database).

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `games_signups`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The front page''s sign-up lists, in three panels.'
BEGIN
  SELECT s.panel, s.id, s.thread_id, s.title, s.complex, s.swf, s.start_date,
         s.lynch_time, s.na_deadline, s.day_length, s.night_length, s.automod,
         s.num_players, s.max_players, s.moderators
    FROM (
      SELECT CASE WHEN g.deadline_speed = 'Fast' THEN 'fast'
                  WHEN g.swf = 'No' THEN 'standard'
                  ELSE 'swf' END AS panel,
             g.id, g.thread_id, g.title, g.complex, g.swf, g.start_date,
             g.lynch_time, g.na_deadline, g.day_length, g.night_length,
             g.automod_id IS NOT NULL AS automod,
             (SELECT COUNT(*) FROM Seats s WHERE s.game_id = g.id) AS num_players,
             g.max_players,
             (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
                FROM Moderators m JOIN Users u ON u.id = m.user_id
               WHERE m.game_id = g.id) AS moderators,
             (DATEDIFF(g.start_date, NOW()) <= 500 AND DATEDIFF(NOW(), g.start_date) <= 3) AS in_window,
             EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = g.id) AS has_moderator
        FROM Games g
       WHERE g.status = 'Sign-up'
    ) s
   WHERE (s.panel = 'fast' AND s.has_moderator
          AND ((s.swf = 'No' AND s.in_window)
               OR (s.swf = 'Yes' AND game_stale_reason(s.id) IS NULL)
               OR s.automod))
      OR (s.panel = 'standard' AND s.has_moderator AND (s.in_window OR s.automod))
      OR (s.panel = 'swf' AND game_stale_reason(s.id) IS NULL)
   ORDER BY FIELD(s.panel, 'fast', 'standard', 'swf'),
            CASE WHEN s.panel = 'fast' THEN s.swf + 0 END,          -- ENUM position: 'Yes' first
            CASE WHEN s.panel IN ('fast', 'standard') THEN s.start_date END,
            CASE WHEN s.panel = 'swf' THEN s.max_players - s.num_players = 0 END,
            CASE WHEN s.panel = 'swf' THEN s.max_players - s.num_players END,
            CASE WHEN s.panel = 'swf' THEN ROUND(s.num_players / s.max_players * 100) END DESC,
            s.id;
END
