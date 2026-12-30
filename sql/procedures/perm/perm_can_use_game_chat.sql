-- perm_can_use_game_chat: the game's communications system: its
-- participants and guests while the game runs, anyone logged in once it is
-- Finished.
--
-- Access: none
-- Called by: chat_mark_all_read, chat_read_window, chat_rooms_view,
--   game_summary and perm_game (inventory: werewolf/php/permissions.php,
--   can_use_game_chat)
-- Parameters: p_user_id (NULL: logged out), p_game_id
-- Returns: 1 or 0
-- Errors: none
--
-- A guest (Guests, issue #68) uses the chat, but reads only the rooms the
-- moderators put them in (perm_can_read_chat_room); being a guest isn't being
-- a participant anywhere else.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_can_use_game_chat`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game''s communications system: its participants and guests while the game runs, anyone logged in once it is Finished.'
BEGIN
  DECLARE v_status varchar(20);
  IF perm_active_level(p_user_id) IS NULL OR p_game_id IS NULL THEN
    RETURN 0;
  END IF;
  SET v_status = perm_effective_status(p_game_id);
  IF v_status IS NULL THEN
    RETURN 0;
  END IF;
  RETURN v_status = 'Finished' OR perm_is_participant(p_user_id, p_game_id)
      OR perm_is_guest(p_user_id, p_game_id);
END
