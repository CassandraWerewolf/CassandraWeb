-- chat_edit: change the text of your own chat message, within 5 minutes.
--
-- Access: player, staff, admin
-- Called by: PUT /api/chat/messages/:id (server/src/api/routes/chat.ts)
-- Parameters: p_user_id, p_message_id; p_message: the new text, already
--   through chatMarkup, safeHtml and markMentions; p_mentions: a JSON array
--   of the display names it mentions (NULL: none)
-- Returns: one row: message_id, edited_at (NULL when the text didn't change)
-- Errors: empty_message; not_allowed (no such message, or you may not read
--   its room); not_found (outside your read window); not_yours (someone
--   else typed it, or it is a notice or an order); message_hidden; too_late
--   (more than 5 minutes after posting); and why you can't post now:
--   not_member, room_locked, you_locked, window_closed, game_finished,
--   game_not_started (chat_post_refusal)
--
-- New in the rebuild (Todd, 2026-12-23): only who typed it, within 5 minutes,
-- and only while they could still post there (a lock or a closed window stops
-- edits too). The text before the edit is kept (Chat_message_edits) for the
-- game's editors, and for everyone once the game is Finished
-- (chat_message_versions). An edit doesn't use a post. It can add mentions,
-- never removes earlier ones (Todd, 2026-12-24; chat_add_mentions).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_edit`(
    IN p_user_id int unsigned, IN p_message_id int unsigned, IN p_message mediumtext, IN p_mentions longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change the text of your own chat message, within 5 minutes.'
body: BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_author int unsigned;
  DECLARE v_kind varchar(10);
  DECLARE v_time datetime;
  DECLARE v_hidden boolean;
  DECLARE v_old mediumtext;
  DECLARE v_root int unsigned;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_refusal varchar(20);
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_message IS NULL OR TRIM(p_message) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'empty_message';
  END IF;

  START TRANSACTION;
  SELECT m.room_id, m.user_id, m.kind, m.post_time, m.hidden_at IS NOT NULL, m.message, m.thread_root_id
    INTO v_room_id, v_author, v_kind, v_time, v_hidden, v_old, v_root
    FROM Chat_messages m WHERE m.id = p_message_id FOR UPDATE;
  IF v_room_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  CALL chat_read_window(p_user_id, v_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF (v_from IS NOT NULL AND v_time < v_from) OR (v_until IS NOT NULL AND v_time > v_until) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_found';
  END IF;
  IF v_author <> p_user_id OR v_kind <> 'message' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_yours';
  END IF;
  IF v_hidden THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'message_hidden';
  END IF;
  IF NOW() > v_time + INTERVAL 5 MINUTE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'too_late';
  END IF;
  SET v_refusal = chat_post_refusal(p_user_id, v_room_id);
  IF v_refusal IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_refusal;
  END IF;

  IF CAST(v_old AS BINARY) = CAST(p_message AS BINARY) THEN
    COMMIT;
    SELECT p_message_id AS message_id, NULL AS edited_at;
    LEAVE body;
  END IF;
  INSERT INTO Chat_message_edits (message_id, message) VALUES (p_message_id, v_old);
  UPDATE Chat_messages SET message = p_message, edited_at = NOW() WHERE id = p_message_id;
  CALL chat_add_mentions(p_message_id, v_room_id, chat_place_id(p_user_id, v_room_id), v_root, p_mentions);
  CALL live_event_add('edit', v_game_id, v_room_id, v_root, p_message_id, NULL, NULL, NULL);
  COMMIT;
  SELECT p_message_id AS message_id, edited_at FROM Chat_messages WHERE id = p_message_id;
END body
