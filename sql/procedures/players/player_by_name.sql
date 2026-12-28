-- player_by_name: the account behind a player page's address (/player/:name,
-- /profile/:name).
--
-- Access: player, staff, admin
-- Called by: GET /api/players/by-name/:name (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/*.php, "select id from Users where name=")
-- Parameters: p_name: as typed in the address (the collation ignores case
--   and accents, as the old lookup did)
-- Returns: one row: id, name (as stored), or no row
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_by_name`(IN p_name varchar(50))
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The account behind a player page''s address (/player/:name, /profile/:name).'
BEGIN
  SELECT u.id, u.name FROM Users u WHERE u.name = p_name ORDER BY u.id LIMIT 1;
END
