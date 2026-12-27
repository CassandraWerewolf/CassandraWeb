-- perm_can_read_chat_room: may this user read the chat room? Its members (a
-- place of their own, or the place of a seat they hold: chat_place_id) and
-- the game's editors may; once the game is Finished, anyone logged in may.
--
-- Access: none
-- Called by: chat_mark_all_read, chat_read_window, chat_rooms_view,
--   game_chat_rooms and perm_chat_room (inventory: werewolf/php/permissions.php,
--   can_read_chat_room)
-- Parameters: p_user_id (NULL: logged out), p_room_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_can_read_chat_room`(p_user_id int unsigned, p_room_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'May this user read the chat room? Its members (a place of their own, or the place of a seat they hold: chat_place_id) and the game''s editors may; once the game is Finished, anyone logged in may.'
BEGIN
  DECLARE v_game_id int unsigned;
  IF perm_active_level(p_user_id) IS NULL THEN
    RETURN 0;
  END IF;
  SET v_game_id = perm_record_game('Chat_rooms', p_room_id);
  IF v_game_id = 0 THEN
    RETURN 0;
  END IF;
  IF perm_effective_status(v_game_id) <=> 'Finished' OR perm_can_edit_game(p_user_id, v_game_id) THEN
    RETURN 1;
  END IF;
  RETURN chat_place_id(p_user_id, p_room_id) IS NOT NULL;
END
