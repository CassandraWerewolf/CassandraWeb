-- chat_read_window: may a user read a chat room, and through which window?
--
-- Access: none
-- Called by: chat_edit, chat_mark_read, chat_members, chat_message_room,
--   chat_message_versions, chat_messages, chat_post, chat_react,
--   chat_rooms_view, chat_search, chat_thread_mark_read, chat_thread_messages,
--   chat_threads, game_phase_log, live_message and push_message_targets
--   (inventory: werewolf/api/_chat.php, chat_room_access;
--   werewolf/php/chat_rules.php, chat_read_window)
-- Parameters: p_user_id, p_room_id; OUT:
--   p_game_id   the room's game (0: no such room)
--   p_readable  1 when the user may read the room: the game's chat
--               (perm_can_use_game_chat) and the room (perm_can_read_chat_room)
--   p_member    1 when the user has a place in the room (their own, or the
--               place of a seat they hold: chat_place_id)
--   p_from      read messages posted at or after this time; NULL: from the start
--   p_until     and at or before this time; NULL: no end (the whole room).
--               A member whose window hasn't closed reads up to NOW().
-- Returns: nothing (the OUT parameters)
-- Errors: none
--
-- A member reads through their window (open to close, both seconds included,
-- as the live chat counted them). A moderator who isn't a member, and anyone
-- once the game is Finished, reads the whole room, as the old full-chat view
-- showed it.
-- chat_place_id is called once, into a variable: inside a WHERE it would run
-- for every row of Chat_users (it reads tables, so MariaDB can't treat its
-- answer as fixed), which took 8 seconds on the VM's data.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_read_window`(
    IN p_user_id int unsigned, IN p_room_id int unsigned,
    OUT p_game_id int unsigned, OUT p_readable boolean, OUT p_member boolean,
    OUT p_from datetime, OUT p_until datetime)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'May a user read a chat room, and through which window?'
body: BEGIN
  DECLARE v_open datetime DEFAULT NULL;
  DECLARE v_close datetime DEFAULT NULL;
  DECLARE v_place int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET p_member = FALSE;

  SET p_game_id = perm_record_game('Chat_rooms', p_room_id);
  SET p_readable = p_game_id <> 0
    AND perm_can_use_game_chat(p_user_id, p_game_id)
    AND perm_can_read_chat_room(p_user_id, p_room_id);
  SET p_member = FALSE;
  SET p_from = NULL;
  SET p_until = NULL;
  IF NOT p_readable THEN
    LEAVE body;
  END IF;

  SET p_member = TRUE;
  SET v_place = chat_place_id(p_user_id, p_room_id);
  SELECT cu.open, cu.close INTO v_open, v_close
    FROM Chat_users cu
   WHERE cu.id = v_place;
  IF p_member AND NOT (perm_effective_status(p_game_id) <=> 'Finished') THEN
    SET p_from = v_open;
    SET p_until = COALESCE(v_close, NOW());
  END IF;
END body
