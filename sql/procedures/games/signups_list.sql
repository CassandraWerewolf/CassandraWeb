-- signups_list: every game in Sign-up, for the apps' sign-up list.
--
-- Access: player, staff, admin
-- Called by: GET /api/signups (server/src/api/routes/games.ts)
--   (inventory: werewolf/api/signups.php)
-- Parameters: p_user_id
-- Returns: one row per game, by start date then id:
--   id, thread_id, title, complex, swf, start_date, full_since, max_players
--   automod         1 for an automod game
--   deadline_speed  'Standard' or 'Fast'
--   lynch_time, na_deadline, day_length, night_length   time
--   signed          how many have signed up (seats)
--   i_am_in         1 when you hold a seat in it
--   stale_reason    game_stale_reason: 'date', 'full', 'open' or NULL
--   moderators      JSON array of {id, name}, by name; NULL when none
-- Errors: none
--
-- As the old endpoint, plus stale_reason, so the app's own copy of the stale
-- rule goes away. The first dusk and dawn are worked out in Node
-- (server/src/games/signups.ts), as the old endpoint did in PHP.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `signups_list`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every game in Sign-up, for the apps'' sign-up list.'
BEGIN
  SELECT g.id, g.thread_id, g.title, g.complex, g.swf, g.start_date, g.full_since, g.max_players,
         g.automod_id IS NOT NULL AS automod, g.deadline_speed,
         g.lynch_time, g.na_deadline, g.day_length, g.night_length,
         (SELECT COUNT(*) FROM Seats s WHERE s.game_id = g.id) AS signed,
         EXISTS (SELECT 1 FROM Players p WHERE p.game_id = g.id AND p.user_id = p_user_id) AS i_am_in,
         game_stale_reason(g.id) AS stale_reason,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
            FROM Moderators m JOIN Users u ON u.id = m.user_id
           WHERE m.game_id = g.id) AS moderators
    FROM Games g
   WHERE g.status = 'Sign-up'
   ORDER BY g.start_date, g.id;
END
