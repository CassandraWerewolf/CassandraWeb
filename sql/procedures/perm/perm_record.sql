-- perm_record: the game a chat room or physics record belongs to, and
-- whether the logged-in user may edit that game.
--
-- Access: player, staff, admin
-- Called by: server/src/permissions.ts (inventory: werewolf/php/permissions.php,
--   require_record_in_game and require_editable_reference)
-- Parameters: p_user_id: the logged-in user; p_table: Chat_rooms, Locations,
--   Exits, Items or Item_templates; p_id
-- Returns: one row: game_id (0: none), can_edit (1 or 0)
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `perm_record`(p_user_id int unsigned, p_table varchar(20), p_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game a chat room or physics record belongs to, and whether the logged-in user may edit that game.'
BEGIN
  DECLARE v_game_id int unsigned DEFAULT perm_record_game(p_table, p_id);
  SELECT v_game_id AS game_id,
         IF(v_game_id = 0, 0, perm_can_edit_game(p_user_id, v_game_id)) AS can_edit;
END
