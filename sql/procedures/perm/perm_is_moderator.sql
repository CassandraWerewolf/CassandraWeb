-- perm_is_moderator: whether a user moderates this very game (not its
-- parent or its sub-threads).
--
-- Access: none
-- Called by: chat_post, chat_setup_place_insert, game_cancel, game_edit_view, game_lock_for_edit,
--   perm_can_edit_game, perm_can_note, perm_is_participant, physics_setup_view, seat_handover,
--   seat_replacement_set and signup_join (inventory:
--   werewolf/php/permissions.php)
-- Parameters: p_user_id, p_game_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_is_moderator`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether a user moderates this very game (not its parent or its sub-threads).'
BEGIN
  RETURN EXISTS (SELECT 1 FROM Moderators m WHERE m.user_id = p_user_id AND m.game_id = p_game_id);
END
