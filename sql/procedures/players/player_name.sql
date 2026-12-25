-- player_name: a player's name by id (a page's heading, and "is there such
-- a player?").
--
-- Access: player, staff, admin
-- Called by: server/src/players/pages.ts (the /api/players/:id endpoints)
-- Parameters: p_player_id
-- Returns: one row: id, name; or none for an unknown player
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_name`(IN p_player_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player''s name by id (a page''s heading, and "is there such a player?").'
BEGIN
  SELECT u.id, u.name FROM Users u WHERE u.id = p_player_id;
END
