-- timezone_people: people and the time zone their profile gives, for the
-- time zone chart: everyone with a profile, or one game's people.
--
-- Access: player, staff, admin
-- Called by: GET /api/timezones and GET /api/games/:id/timezones
--   (server/src/api/routes/game.ts)
--   (inventory: werewolf/timezone_functions.php timezone_chart, view
--   Users_game_all)
-- Parameters: p_game_id: NULL for everyone, else the game's seat holders
--   (replaced ones too) and moderators
-- Returns: one row per person with a zone, by name: id, name, zone
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `timezone_people`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'People and the time zone their profile gives, for the time zone chart: everyone with a profile, or one game''s people.'
BEGIN
  SELECT u.id, u.name, b.time_zone AS zone
    FROM Users u
    JOIN Bio b ON b.user_id = u.id
   WHERE NULLIF(b.time_zone, '') IS NOT NULL
     AND (p_game_id IS NULL
          OR EXISTS (SELECT 1 FROM Players p WHERE p.game_id = p_game_id AND p.user_id = u.id)
          OR EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p_game_id AND m.user_id = u.id))
   ORDER BY u.name, u.id;
END
