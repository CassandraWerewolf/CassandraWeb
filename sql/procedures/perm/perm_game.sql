-- perm_game: what the logged-in user may do with a game, every rule at once.
--
-- Access: player, staff, admin
-- Called by: server/src/permissions.ts (inventory: werewolf/php/permissions.php)
-- Parameters: p_user_id: the logged-in user, as the auth hook resolved it; p_game_id
-- Returns: one row: game_id, status (a sub-thread's is its parent's),
--   can_edit, can_close, is_participant, is_current_player, can_use_chat
--   (each 1 or 0); no row for an unknown game
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `perm_game`(p_user_id int unsigned, p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'What the logged-in user may do with a game, every rule at once.'
BEGIN
  SELECT g.id AS game_id,
         perm_effective_status(g.id) AS status,
         perm_can_edit_game(p_user_id, g.id) AS can_edit,
         perm_can_close_game(p_user_id, g.id) AS can_close,
         perm_is_participant(p_user_id, g.id) AS is_participant,
         perm_is_current_player(p_user_id, g.id) AS is_current_player,
         perm_can_use_game_chat(p_user_id, g.id) AS can_use_chat
    FROM Games g
   WHERE g.id = p_game_id;
END
