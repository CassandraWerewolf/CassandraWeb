-- role_types_list: the role types a seat can have (Villager, Werewolf, ...),
-- for the moderator's seat editor.
--
-- Access: player, staff, admin
-- Called by: GET /api/role-types (inventory: werewolf/edit_game_functions.php
--   roletype_dropdown)
-- Parameters: none
-- Returns: id, type; by type, as the old dropdown
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `role_types_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The role types a seat can have (Villager, Werewolf, ...), for the moderator''s seat editor.'
BEGIN
  SELECT r.id, r.type FROM Roles r ORDER BY r.type, r.id;
END
