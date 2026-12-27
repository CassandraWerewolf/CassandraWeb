-- perm_is_current_player: someone who holds a seat in this game now: a
-- player or the latest replacement; not a player who was replaced, not a
-- moderator. Only this game, not a sub-thread's parent: orders change this
-- game's seats.
--
-- Access: none
-- Called by: game_summary, note_set, notes_for_game, order_seat, perm_game and
--   physics_player_seat (inventory: werewolf/php/permissions.php,
--   is_current_player)
-- Parameters: p_user_id (NULL: logged out), p_game_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_is_current_player`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Someone who holds a seat in this game now: a player or the latest replacement; not a player who was replaced, not a moderator. Only this game, not a sub-thread''s parent: orders change this game''s seats.'
BEGIN
  IF perm_active_level(p_user_id) IS NULL OR p_game_id IS NULL THEN
    RETURN 0;
  END IF;
  RETURN perm_is_player_of(p_user_id, p_game_id, 0, 0);
END
