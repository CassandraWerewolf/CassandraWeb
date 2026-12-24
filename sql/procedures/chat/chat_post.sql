-- chat_post: post a message in a chat room: in the main flow or in a thread,
-- quoting a message or not, mentioning members or not.
--
-- Access: player, staff, admin
-- Called by: POST /api/chat/rooms/:id/messages (phase 5)
--   (inventory: werewolf/php/chat_rules.php chat_post_message,
--   werewolf/api/chat_send.php, werewolf/get_game_chat.php)
-- Parameters: p_user_id, p_room_id; p_message: the text already through
--   chatMarkup, safeHtml and markMentions (shared/src/chat, server/src/html);
--   p_client_id: the app's id for this message (NULL: none); a resend with
--   the same id returns the first copy's id and posts nothing;
--   p_reply_to_id: a message to quote (NULL: none); p_thread_root_id: the
--   thread to reply in (NULL: the main flow); p_mentions: a JSON array of the
--   display names mentioned (NULL: none)
-- Returns: one row: message_id
-- Errors: empty_message; not_allowed (no such room, or you may not read it);
--   not_member, room_locked, you_locked, window_closed, game_finished,
--   game_not_started (chat_post_refusal); client_id_used (the id belongs to
--   your message in another room); not_found (the quoted message or the
--   thread isn't in this room's flow, or is outside your read window);
--   message_hidden (it was hidden by a moderator); not_a_thread (the thread's
--   first message is itself a reply)
--
-- The line records who typed it (user_id) and, when posted from a seat's
-- place, the seat (seat_id): a replacement posts from the seat they hold
-- (chat_place_id). Post limits count down for everyone but the game's
-- moderators, thread replies too; at 0 the triggers lock the room or the
-- poster's place. The room's row and the poster's place are locked first, so
-- of two posts racing for the last one allowed, one is posted and the other
-- refused (the old code checked, then wrote, so both got through), and a
-- resend racing its first copy finds it. Changed on purpose: "moderator" is
-- perm_is_moderator of the room's game (the old code read the first row of
-- the Users_game_all view, which a moderator who is also a player could miss).
--
-- New in the rebuild (Todd, 2026-12-23; step 4.5c-2 part B):
--   - quoting: a message of the same flow (the main flow, or the same thread,
--     whose first message counts as part of it);
--   - threads, one level deep: a reply's thread starts at a main-flow message
--     (the database refuses a reply to a reply as well);
--   - mentions: each name matches only the room's visible members with that
--     exact name (hidden members and members who left never; two who look
--     the same are both mentioned); your own place and unknown names are
--     left out. A seat's place records the seat, so its holder now gets it;
--   - who is in a thread (Chat_thread_reads): whoever replies, whoever is
--     mentioned in it, and the first message's author once a reply arrives
--     (the seat's holder now, for a line from a seat; never Cassandra).
-- Posting marks your read pointer up to your message: in the main flow your
-- room pointer (Chat_reads), as the old chat marked the room read after a
-- post; in a thread your pointer in that thread.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_post`(
    IN p_user_id int unsigned, IN p_room_id int unsigned, IN p_message mediumtext,
    IN p_client_id varchar(64), IN p_reply_to_id int unsigned, IN p_thread_root_id int unsigned,
    IN p_mentions longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
body: BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_lock_room int unsigned;
  DECLARE v_place int unsigned;
  DECLARE v_seat_id int unsigned;
  DECLARE v_refusal varchar(20);
  DECLARE v_message_id int unsigned;
  DECLARE v_earlier_id int unsigned DEFAULT NULL;
  DECLARE v_earlier_room int unsigned;
  DECLARE v_ref_room int unsigned;
  DECLARE v_ref_root int unsigned;
  DECLARE v_ref_time datetime;
  DECLARE v_ref_hidden boolean;
  DECLARE v_found boolean;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_found = FALSE;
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
  SET v_place = chat_place_id(p_user_id, p_room_id);
  SELECT cu.seat_id INTO v_seat_id FROM Chat_users cu WHERE cu.id = v_place FOR UPDATE;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  -- A resend: the first copy, posted nothing twice.
  IF p_client_id IS NOT NULL THEN
    SET v_found = TRUE;
    SELECT m.id, m.room_id INTO v_earlier_id, v_earlier_room
      FROM Chat_messages m WHERE m.user_id = p_user_id AND m.client_id = p_client_id;
    IF v_found AND v_earlier_id IS NOT NULL THEN
      IF v_earlier_room <> p_room_id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'client_id_used';
      END IF;
      COMMIT;
      SELECT v_earlier_id AS message_id;
      LEAVE body;
    END IF;
  END IF;

  SET v_refusal = chat_post_refusal(p_user_id, p_room_id);
  IF v_refusal IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_refusal;
  END IF;

  -- The thread: a main-flow message of this room inside your window.
  IF p_thread_root_id IS NOT NULL THEN
    SET v_found = TRUE;
    SELECT m.room_id, m.thread_root_id, m.post_time, m.hidden_at IS NOT NULL
      INTO v_ref_room, v_ref_root, v_ref_time, v_ref_hidden
      FROM Chat_messages m WHERE m.id = p_thread_root_id;
    IF NOT v_found OR v_ref_room <> p_room_id
       OR (v_from IS NOT NULL AND v_ref_time < v_from) OR (v_until IS NOT NULL AND v_ref_time > v_until) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_found';
    END IF;
    IF v_ref_root IS NOT NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_a_thread';
    END IF;
    IF v_ref_hidden THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'message_hidden';
    END IF;
  END IF;

  -- The quote: a message of the same flow inside your window.
  IF p_reply_to_id IS NOT NULL THEN
    SET v_found = TRUE;
    SELECT m.room_id, m.thread_root_id, m.post_time, m.hidden_at IS NOT NULL
      INTO v_ref_room, v_ref_root, v_ref_time, v_ref_hidden
      FROM Chat_messages m WHERE m.id = p_reply_to_id;
    IF NOT v_found OR v_ref_room <> p_room_id
       OR NOT (v_ref_root <=> p_thread_root_id OR p_reply_to_id <=> p_thread_root_id)
       OR (v_from IS NOT NULL AND v_ref_time < v_from) OR (v_until IS NOT NULL AND v_ref_time > v_until) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_found';
    END IF;
    IF v_ref_hidden THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'message_hidden';
    END IF;
  END IF;

  INSERT INTO Chat_messages (room_id, user_id, seat_id, client_id, message, post_time, reply_to_id, thread_root_id)
  VALUES (p_room_id, p_user_id, v_seat_id, p_client_id, p_message, NOW(), p_reply_to_id, p_thread_root_id);
  SET v_message_id = LAST_INSERT_ID();
  IF NOT perm_is_moderator(p_user_id, v_game_id) THEN
    UPDATE Chat_rooms SET remaining_post = remaining_post - 1 WHERE id = p_room_id;
    UPDATE Chat_users SET remaining_post = remaining_post - 1 WHERE id = v_place;
  END IF;

  -- Mentions: the room's visible members with exactly those names.
  IF p_mentions IS NOT NULL THEN
    INSERT IGNORE INTO Chat_mentions (message_id, seat_id, user_id)
    SELECT DISTINCT v_message_id, cu.seat_id, cu.user_id
      FROM JSON_TABLE(p_mentions, '$[*]' COLUMNS (name varchar(100) PATH '$')) j
      JOIN Chat_users cu ON cu.room_id = p_room_id
      LEFT JOIN Players h ON h.seat_id = cu.seat_id
            AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
      JOIN Users u ON u.id = COALESCE(cu.user_id, h.user_id)
     WHERE CAST(COALESCE(cu.alias, u.name) AS BINARY) = CAST(j.name AS BINARY)
       AND NOT (CAST(COALESCE(cu.alias, u.name) AS BINARY) <=> '<!-- invis -->')
       AND NOT (cu.`lock` <> 'Off' AND cu.close IS NOT NULL)
       AND NOT (cu.id <=> v_place);
  END IF;

  IF p_thread_root_id IS NULL THEN
    -- Your own post marks the room read up to it, as the old chat did.
    INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (p_user_id, p_room_id, v_message_id)
      ON DUPLICATE KEY UPDATE last_read_id = GREATEST(last_read_id, VALUES(last_read_id));
  ELSE
    -- You're in the thread, read up to your reply.
    INSERT INTO Chat_thread_reads (user_id, root_id, room_id, last_read_id) VALUES (p_user_id, p_thread_root_id, p_room_id, v_message_id)
      ON DUPLICATE KEY UPDATE last_read_id = GREATEST(COALESCE(last_read_id, 0), VALUES(last_read_id));
    -- The first message's author (the seat's holder now), and everyone mentioned here.
    INSERT IGNORE INTO Chat_thread_reads (user_id, root_id, room_id)
    SELECT x.user_id, p_thread_root_id, p_room_id
      FROM (SELECT COALESCE(h.user_id, root.user_id) AS user_id
              FROM Chat_messages root
              LEFT JOIN Players h ON h.seat_id = root.seat_id
                    AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
             WHERE root.id = p_thread_root_id
            UNION
            SELECT COALESCE(mn.user_id, h.user_id)
              FROM Chat_mentions mn
              LEFT JOIN Players h ON h.seat_id = mn.seat_id
                    AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
             WHERE mn.message_id = v_message_id) x
     WHERE x.user_id IS NOT NULL AND x.user_id <> 306;
  END IF;
  COMMIT;
  SELECT v_message_id AS message_id;
END
