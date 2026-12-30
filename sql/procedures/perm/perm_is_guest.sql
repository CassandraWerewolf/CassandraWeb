-- perm_is_guest: whether a user is one of this very game's guests (Guests,
-- issue #68): someone the moderators let into chat rooms without a seat.
--
-- Access: none
-- Called by: chat_setup_place_insert, game_seat_add, game_set_moderators,
--   perm_can_note, perm_can_use_game_chat, seat_handover and signup_join
-- Parameters: p_user_id, p_game_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_is_guest`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether a user is one of this very game''s guests (Guests, issue #68): someone the moderators let into chat rooms without a seat.'
BEGIN
  RETURN EXISTS (SELECT 1 FROM Guests gu WHERE gu.user_id = p_user_id AND gu.game_id = p_game_id);
END
