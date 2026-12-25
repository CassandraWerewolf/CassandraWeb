-- timezones_list: the time zones players can choose in their profile.
--
-- Access: player, staff, admin
-- Called by: GET /api/timezones (server/src/api/routes/game.ts)
--   (inventory: werewolf/timezone_functions.php timezone_chart)
-- Parameters: none
-- Returns: one row per zone, by offset: zone (a letter), gmt (whole hours
--   from GMT, standard time), description
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `timezones_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The time zones players can choose in their profile.'
BEGIN
  SELECT t.zone, t.GMT AS gmt, t.description FROM Timezones t ORDER BY t.GMT, t.zone;
END
