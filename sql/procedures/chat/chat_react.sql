-- chat_react: add an emoji reaction to a chat message, or take yours back.
--
-- Access: player, staff, admin
-- Called by: PUT /api/chat/messages/:id/reactions (server/src/api/routes/chat.ts)
-- Parameters: p_user_id, p_message_id; p_emoji: the emoji (1 to 32 bytes;
--   the server checks it is one emoji); p_on: 1 to add, 0 to take back
-- Returns: one row: message_id, reactions (chat_reactions_json, as you see
--   them now)
-- Errors: not_allowed (no such message, or you may not read its room);
--   not_found (the message is outside your read window); message_hidden;
--   bad_emoji; hidden_member (you're hidden in this room); and why you can't
--   post now: not_member, room_locked, you_locked, window_closed,
--   game_finished, game_not_started (chat_post_refusal)
--
-- New in the rebuild (Todd, 2026-12-23). Reacting doesn't use a post, but it
-- needs you to be able to post now, so a reaction can't stand in for a
-- message: at 0 posts left the triggers have locked you or the room, which
-- refuses reactions too. Taking a reaction back follows the same rule.
-- Hidden members can't react (Todd, 2026-12-24): a reaction under no name
-- would still show that someone hidden is in the room. A reaction records
-- the seat you react from (shown under the room's name for it); adding one
-- you already have, or taking back one you don't, changes nothing.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_react`(
    IN p_user_id int unsigned, IN p_message_id int unsigned, IN p_emoji varchar(255), IN p_on boolean)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add an emoji reaction to a chat message, or take yours back.'
BEGIN
  DECLARE v_room_id int unsigned DEFAULT NULL;
  DECLARE v_time datetime;
  DECLARE v_hidden boolean;
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_place int unsigned;
  DECLARE v_seat_id int unsigned;
  DECLARE v_alias varchar(50);
  DECLARE v_refusal varchar(20);
  DECLARE v_root int unsigned;
  DECLARE v_changed int DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SELECT m.room_id, m.post_time, m.hidden_at IS NOT NULL, m.thread_root_id INTO v_room_id, v_time, v_hidden, v_root
    FROM Chat_messages m WHERE m.id = p_message_id;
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
  IF v_hidden THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'message_hidden';
  END IF;
  IF p_emoji IS NULL OR p_emoji = '' OR OCTET_LENGTH(p_emoji) > 32 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_emoji';
  END IF;

  SET v_place = chat_place_id(p_user_id, v_room_id);
  SELECT cu.seat_id, cu.alias INTO v_seat_id, v_alias FROM Chat_users cu WHERE cu.id = v_place;
  IF CAST(v_alias AS BINARY) <=> '<!-- invis -->' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'hidden_member';
  END IF;
  SET v_refusal = chat_post_refusal(p_user_id, v_room_id);
  IF v_refusal IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_refusal;
  END IF;

  START TRANSACTION;
  IF p_on THEN
    INSERT IGNORE INTO Chat_reactions (message_id, user_id, seat_id, emoji) VALUES (p_message_id, p_user_id, v_seat_id, p_emoji);
  ELSE
    DELETE FROM Chat_reactions WHERE message_id = p_message_id AND user_id = p_user_id AND emoji = p_emoji;
  END IF;
  SET v_changed = ROW_COUNT();
  IF v_changed > 0 THEN
    CALL live_event_add('reaction', v_game_id, v_room_id, v_root, p_message_id, NULL, NULL, NULL);
  END IF;
  COMMIT;
  SELECT p_message_id AS message_id, chat_reactions_json(p_user_id, p_message_id) AS reactions;
END
