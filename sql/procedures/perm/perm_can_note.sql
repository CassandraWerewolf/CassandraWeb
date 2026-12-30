-- perm_can_note: who may keep private notes on this game's seats: someone
-- who holds a seat in it now, one of its moderators, or one of its guests
-- (Todd, 2026-12-29). Only this game, not a sub-thread's parent. Not a
-- player who was replaced, a moderator or guest taken off the list, or an
-- admin who doesn't moderate it. The notes stay private to their writer
-- either way.
--
-- Access: none
-- Called by: game_summary, note_set and notes_for_game
-- Parameters: p_user_id (NULL: logged out), p_game_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_can_note`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who may keep private notes on this game''s seats: someone who holds a seat in it now, one of its moderators, or one of its guests (Todd, 2026-12-29). Only this game, not a sub-thread''s parent. Not a player who was replaced, a moderator or guest taken off the list, or an admin who doesn''t moderate it. The notes stay private to their writer either way.'
BEGIN
  IF perm_active_level(p_user_id) IS NULL OR p_game_id IS NULL THEN
    RETURN 0;
  END IF;
  RETURN perm_is_current_player(p_user_id, p_game_id)
      OR perm_is_moderator(p_user_id, p_game_id)
      OR perm_is_guest(p_user_id, p_game_id);
END
