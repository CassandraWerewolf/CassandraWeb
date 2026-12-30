-- perm_was_moderator: whether a user used to moderate this very game and was
-- taken off its moderator list (Former_moderators).
--
-- Access: none
-- Called by: game_seat_add, game_set_guests, seat_handover and signup_join
-- Parameters: p_user_id, p_game_id
-- Returns: 1 or 0
-- Errors: none
--
-- Todd, 2026-12-30: a former moderator can't become a guest or a player in a
-- game they used to moderate. They keep their chat places and know the roles.
-- Only removals since 2026-12-30 are recorded.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_was_moderator`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether a user used to moderate this very game and was taken off its moderator list (Former_moderators).'
BEGIN
  RETURN EXISTS (SELECT 1 FROM Former_moderators fm WHERE fm.user_id = p_user_id AND fm.game_id = p_game_id);
END
