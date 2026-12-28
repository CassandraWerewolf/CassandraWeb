-- live_message: one chat message as a viewer sees it, for the live stream.
--
-- Access: player, staff, admin
-- Called by: server/src/live/hub.ts (a message, edit, reaction or hide event,
--   fetched as each viewer)
-- Parameters: p_user_id (the viewer), p_message_id
-- Returns: the message's row exactly as chat_messages (a main-flow line) or
--   chat_thread_messages (a thread reply) would give this viewer (see
--   chat_message_rows), or no row when they may not read it: not in the
--   room, outside their read window, or no such message
-- Errors: none
--
-- The live stream can show no more than a page load would: the same rules
-- (read windows, aliases, hidden members, a hidden message's text only for
-- editors, avatars only under real names) come from the same procedure.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `live_message`(IN p_user_id int unsigned, IN p_message_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'One chat message as a viewer sees it, for the live stream.'
body: BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_root_id int unsigned;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_room_id = NULL;

  SELECT m.room_id, m.thread_root_id INTO v_room_id, v_root_id FROM Chat_messages m WHERE m.id = p_message_id;
  IF v_room_id IS NOT NULL THEN
    CALL chat_read_window(p_user_id, v_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  END IF;
  IF v_room_id IS NULL OR NOT v_readable THEN
    SELECT NULL AS id FROM DUAL WHERE FALSE;
    LEAVE body;
  END IF;
  CALL chat_message_rows(p_user_id, v_room_id, v_root_id, v_from, v_until,
    perm_can_edit_game(p_user_id, v_game_id), perm_effective_status(v_game_id) <=> 'Finished',
    p_message_id - 1, p_message_id + 1, 1);
END body
