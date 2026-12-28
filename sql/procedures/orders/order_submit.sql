-- order_submit: give a game order, or cancel one, and post it to the chosen
-- chat rooms.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/orders (server/src/api/routes/orders.ts; inventory:
--   werewolf/php/game_orders.php, game_order_submit; werewolf/game_action.php)
-- Parameters: p_user_id, p_game_id; p_action: one of your actions, as
--   order_view lists it; p_target_id: a person from order_targets (NULL: none);
--   p_daykill: the target is today's day kill victim; p_note: the note,
--   already through safeHtml ('' or NULL: none); p_room_ids: a JSON array of
--   room ids from order_rooms (NULL: none); p_cancel: cancel the order that
--   counts today for this action (any target or note sent is ignored)
-- Returns: one row: order_id, messages (a JSON array of {room_id, message_id})
-- Errors: checked in this order: no_seat; dead; locked; bad_action;
--   nothing_to_cancel (a cancel with no order today for the action);
--   bad_target (not on your list, or both a person and the day kill victim);
--   daykill_at_night; target_required (your list has targets and you chose
--   none); bad_text (your orders take no note); text_too_long (over 255
--   characters); bad_room (a room not on order_rooms)
--
-- The order is the seat's (Todd, 2026-12-24): a cancel finds the order that
-- counts today for the seat (in a group, the group's), whoever gave it, and
-- repeats its target and note (cancel = 2). The chat line reads "<b>Kill Bob
-- note</b>" or "<b>Canceled Kill Bob note</b>"; it is kind 'order', from your
-- place in the room (the seat's), uses no post (as the old order form), and
-- marks the room read up to it (as your own posts do). The seat row is locked
-- FOR UPDATE first, so two orders from one seat (or a lock racing an order)
-- go one after the other.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_submit`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_action varchar(255),
    IN p_target_id int unsigned, IN p_daykill boolean, IN p_note varchar(4000),
    IN p_room_ids longtext, IN p_cancel boolean)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Give a game order, or cancel one, and post it to the chosen chat rooms.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note_allowed boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  DECLARE v_found boolean DEFAULT TRUE;
  DECLARE v_target_id int unsigned DEFAULT p_target_id;
  DECLARE v_daykill boolean DEFAULT COALESCE(p_daykill, FALSE);
  DECLARE v_note varchar(4000) DEFAULT COALESCE(p_note, '');
  DECLARE v_target_name varchar(100) DEFAULT NULL;
  DECLARE v_line mediumtext;
  DECLARE v_order_id int unsigned;
  DECLARE v_room int unsigned DEFAULT 0;
  DECLARE v_message_id int unsigned;
  DECLARE v_messages longtext DEFAULT JSON_ARRAY();
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_found = FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note_allowed, v_actions);
  -- Lock the seat, then read its settings again as they are now.
  SELECT id INTO v_seat FROM Seats WHERE id = v_seat FOR UPDATE;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note_allowed, v_actions);
  IF NOT v_alive THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'dead';
  END IF;
  IF v_locked THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'locked';
  END IF;
  IF p_action IS NULL OR NOT EXISTS (SELECT 1 FROM JSON_TABLE(v_actions, '$[*]' COLUMNS (a varchar(1000) PATH '$')) j
                                      WHERE CAST(j.a AS BINARY) = CAST(p_action AS BINARY)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_action';
  END IF;

  IF p_cancel THEN
    CALL order_current_fill(p_game_id, v_seat, v_group, v_day);
    SET v_found = TRUE;
    SELECT c.target_id, c.target_daykill, c.user_text INTO v_target_id, v_daykill, v_note
      FROM order_current_list c WHERE c.`desc` = p_action ORDER BY c.last_updated DESC, c.id DESC LIMIT 1;
    DROP TEMPORARY TABLE order_current_list;
    IF NOT v_found THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nothing_to_cancel';
    END IF;
  ELSE
    CALL order_targets_fill(p_game_id, v_type, v_phase);
    IF v_daykill AND v_target_id IS NOT NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_target';
    END IF;
    IF v_daykill AND v_phase = 'night' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'daykill_at_night';
    END IF;
    IF v_daykill OR v_target_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM order_targets_list t
                      WHERE (v_daykill AND t.daykill) OR (NOT v_daykill AND t.target_id = v_target_id)) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_target';
      END IF;
    ELSEIF EXISTS (SELECT 1 FROM order_targets_list) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'target_required';
    END IF;
    DROP TEMPORARY TABLE order_targets_list;
    IF CHAR_LENGTH(v_note) > 0 AND NOT v_note_allowed THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_text';
    END IF;
    IF CHAR_LENGTH(v_note) > 255 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'text_too_long';
    END IF;
  END IF;
  IF v_daykill THEN
    SET v_target_name = 'Day kill victim';
  ELSEIF v_target_id IS NOT NULL THEN
    SELECT name INTO v_target_name FROM Users WHERE id = v_target_id;
  END IF;

  DROP TEMPORARY TABLE IF EXISTS order_submit_rooms;
  CREATE TEMPORARY TABLE order_submit_rooms (room_id int unsigned NOT NULL PRIMARY KEY) ENGINE=MEMORY;
  INSERT IGNORE INTO order_submit_rooms (room_id)
  SELECT j.room_id FROM JSON_TABLE(COALESCE(p_room_ids, '[]'), '$[*]' COLUMNS (room_id int unsigned PATH '$')) j
   WHERE j.room_id IS NOT NULL;
  IF EXISTS (SELECT 1 FROM order_submit_rooms x
              WHERE NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.room_id AND r.game_id = p_game_id)
                 OR chat_post_refusal(p_user_id, x.room_id) IS NOT NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_room';
  END IF;

  INSERT INTO Game_orders (user_id, seat_id, game_id, `desc`, target_id, target_daykill, user_text, cancel, day)
  VALUES (p_user_id, v_seat, p_game_id, p_action, v_target_id, v_daykill, v_note, IF(p_cancel, 2, NULL), v_day);
  SET v_order_id = LAST_INSERT_ID();

  SET v_line = CONCAT('<b>', IF(p_cancel, 'Canceled ', ''),
                      TRIM(TRAILING ' ' FROM CONCAT(html_escape(p_action), ' ',
                                                    COALESCE(CONCAT(html_escape(v_target_name), ' '), ''), v_note)),
                      '</b>');
  rooms: LOOP
    SET v_found = TRUE;
    SELECT MIN(room_id) INTO v_room FROM order_submit_rooms WHERE room_id > v_room;
    IF v_room IS NULL THEN
      LEAVE rooms;
    END IF;
    INSERT INTO Chat_messages (room_id, user_id, seat_id, message, post_time, kind)
    SELECT v_room, p_user_id, cu.seat_id, v_line, NOW(), 'order'
      FROM Chat_users cu WHERE cu.room_id = v_room AND cu.id = chat_place_id(p_user_id, v_room);
    SET v_message_id = LAST_INSERT_ID();
    INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (p_user_id, v_room, v_message_id)
      ON DUPLICATE KEY UPDATE last_read_id = GREATEST(last_read_id, VALUES(last_read_id));
    SET v_messages = JSON_ARRAY_APPEND(v_messages, '$', JSON_OBJECT('room_id', v_room, 'message_id', v_message_id));
    CALL live_event_add('message', p_game_id, v_room, NULL, v_message_id, v_order_id, v_seat, NULL);
  END LOOP;
  DROP TEMPORARY TABLE order_submit_rooms;
  CALL live_event_add('order', p_game_id, NULL, NULL, NULL, v_order_id, v_seat, NULL);
  COMMIT;
  SELECT v_order_id AS order_id, v_messages AS messages;
END
