-- chat_post: post a message in a chat room.
--
-- Access: player, staff, admin
-- Called by: POST /api/chat/rooms/:id/messages (phase 5)
--   (inventory: werewolf/php/chat_rules.php chat_post_message,
--   werewolf/api/chat_send.php, werewolf/get_game_chat.php)
-- Parameters: p_user_id, p_room_id; p_message: the text already through
--   chatMarkup and safeHtml (shared/src/chat, server/src/html)
-- Returns: one row: message_id
-- Errors: empty_message; not_allowed (no such room, or you may not read it);
--   not_member, room_locked, you_locked, window_closed, game_finished,
--   game_not_started (chat_post_refusal)
--
-- Posting marks the room read up to the new message (your read pointer,
-- Chat_users.last_read_id), as the old chat marked it read after a post.
-- Post limits count down for everyone but the game's moderators; at 0 the
-- triggers lock the room or the poster's place. The room's row and the
-- poster's place are locked first, so of two posts racing for the last one
-- allowed, one is posted and the other refused (the old code checked, then
-- wrote, so both got through). Changed on purpose: "moderator" is
-- perm_is_moderator of the room's game (the old code read the first row of
-- the Users_game_all view, which a moderator who is also a player could
-- miss).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_post`(IN p_user_id int unsigned, IN p_room_id int unsigned, IN p_message mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_lock_room int unsigned;
  DECLARE v_lock_place int unsigned;
  DECLARE v_refusal varchar(20);
  DECLARE v_message_id int unsigned;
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
  -- Lock first, so every check below reads the rows as they are now.
  SELECT r.id INTO v_lock_room FROM Chat_rooms r WHERE r.id = p_room_id FOR UPDATE;
  SELECT cu.room_id INTO v_lock_place FROM Chat_users cu WHERE cu.room_id = p_room_id AND cu.user_id = p_user_id FOR UPDATE;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SET v_refusal = chat_post_refusal(p_user_id, p_room_id);
  IF v_refusal IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_refusal;
  END IF;

  INSERT INTO Chat_messages (room_id, user_id, message, post_time) VALUES (p_room_id, p_user_id, p_message, NOW());
  SET v_message_id = LAST_INSERT_ID();
  IF NOT perm_is_moderator(p_user_id, v_game_id) THEN
    UPDATE Chat_rooms SET remaining_post = remaining_post - 1 WHERE id = p_room_id;
    UPDATE Chat_users SET remaining_post = remaining_post - 1 WHERE room_id = p_room_id AND user_id = p_user_id;
  END IF;
  -- Your own post marks the room read up to it, as the old chat did.
  UPDATE Chat_users SET last_read_id = v_message_id WHERE room_id = p_room_id AND user_id = p_user_id;
  COMMIT;
  SELECT v_message_id AS message_id;
END
