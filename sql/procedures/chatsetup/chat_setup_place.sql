-- chat_setup_place: lock one place (membership) of a room for a change, and
-- say whether it is a moderator's.
--
-- Access: none
-- Called by: chat_place_lock, chat_place_remove, chat_place_reset,
--   chat_place_set and chat_place_window, after chat_setup_room
-- Parameters: p_game_id, p_room_id, p_place_id (Chat_users.id); p_for: 'any',
--   or 'limits' for a change a moderator's place can't take (removing,
--   locking, a post limit, a read window, hiding, a reset)
-- Returns: OUT p_moderator: 1 when it is a person's place and that person
--   moderates the game
-- Errors: place_not_found (not a place of this room); moderator_place
--   (p_for = 'limits' on a moderator's place: the old page had no such
--   controls for moderators, who are in every room)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_place`(
    IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned,
    IN p_for varchar(10), OUT p_moderator tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Lock one place (membership) of a room for a change, and say whether it is a moderator''s.'
BEGIN
  DECLARE v_id int unsigned DEFAULT NULL;
  DECLARE v_user int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id = NULL;
  SELECT id, user_id INTO v_id, v_user FROM Chat_users WHERE id = p_place_id AND room_id = p_room_id FOR UPDATE;
  IF v_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'place_not_found';
  END IF;
  SET p_moderator = v_user IS NOT NULL AND EXISTS (SELECT 1 FROM Moderators WHERE game_id = p_game_id AND user_id = v_user);
  IF p_moderator AND p_for = 'limits' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_place';
  END IF;
END
