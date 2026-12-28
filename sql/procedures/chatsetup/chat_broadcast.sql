-- chat_broadcast: a moderator posts one message in several (or all) rooms of
-- the game at once.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/broadcast (inventory:
--   werewolf/game_chat_functions.php broadcast_form, werewolf/get_game_chat.php
--   with game_id or a list of rooms; rpc:broadcast_form)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_message: the text
--   already through chatMarkup and safeHtml (server/src/chat/rules.ts
--   composeMessage); p_client_id: the app's id for this broadcast (a resend
--   with the same id posts nothing twice); p_rooms: a JSON array of room ids,
--   or NULL for every room of the game
-- Returns: one row: rooms (how many rooms have it)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   empty_message; bad_chat_value (no client id, or not a list of ids);
--   room_not_found (one isn't this game's: nothing is posted)
--
-- Each line is kind 'broadcast', from the moderator (no seat), in one
-- transaction, with a 'message' event per room for the live stream. Changed
-- on purpose (Todd, 2026-12-24): it reaches locked rooms too and never
-- counts against a post limit; the old one skipped locked rooms silently,
-- and stopped at the first room the moderator wasn't a member of. Posting
-- marks the moderator's read pointer up to their line, as chat_post does.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_broadcast`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_message mediumtext, IN p_client_id varchar(48),
    IN p_rooms longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator posts one message in several (or all) rooms of the game at once.'
BEGIN
  DECLARE v_count int unsigned;
  DECLARE v_room, v_message int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_rooms CURSOR FOR SELECT id FROM broadcast_rooms ORDER BY id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS broadcast_rooms;
    RESIGNAL;
  END;

  IF p_message IS NULL OR TRIM(p_message) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'empty_message';
  END IF;
  IF p_client_id IS NULL OR p_client_id = ''
     OR (p_rooms IS NOT NULL AND (JSON_VALID(p_rooms) = 0 OR JSON_TYPE(p_rooms) <> 'ARRAY' OR JSON_LENGTH(p_rooms) = 0)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS broadcast_rooms;
  CREATE TEMPORARY TABLE broadcast_rooms (id int unsigned NOT NULL PRIMARY KEY);

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  IF p_rooms IS NULL THEN
    INSERT INTO broadcast_rooms (id) SELECT id FROM Chat_rooms WHERE game_id = p_game_id;
  ELSE
    INSERT IGNORE INTO broadcast_rooms (id)
      SELECT j.id FROM JSON_TABLE(p_rooms, '$[*]' COLUMNS (id bigint PATH '$')) j WHERE j.id IS NOT NULL;
    SET v_count = (SELECT COUNT(*) FROM broadcast_rooms);
    IF v_count <> JSON_LENGTH(p_rooms) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
    END IF;
    IF (SELECT COUNT(*) FROM Chat_rooms r JOIN broadcast_rooms b ON b.id = r.id WHERE r.game_id = p_game_id) <> v_count THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room_not_found';
    END IF;
  END IF;
  SET v_count = (SELECT COUNT(*) FROM broadcast_rooms);

  OPEN c_rooms;
  each_room: LOOP
    SET v_done = 0;
    FETCH c_rooms INTO v_room;
    IF v_done THEN LEAVE each_room; END IF;
    IF NOT EXISTS (SELECT 1 FROM Chat_messages
                    WHERE user_id = p_user_id AND client_id = CONCAT(p_client_id, '/', v_room)) THEN
      INSERT INTO Chat_messages (room_id, user_id, seat_id, client_id, kind, message, post_time)
      VALUES (v_room, p_user_id, NULL, CONCAT(p_client_id, '/', v_room), 'broadcast', p_message, NOW());
      SET v_message = LAST_INSERT_ID();
      INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (p_user_id, v_room, v_message)
        ON DUPLICATE KEY UPDATE last_read_id = GREATEST(last_read_id, VALUES(last_read_id));
      CALL live_event_add('message', p_game_id, v_room, NULL, v_message, NULL, NULL, NULL);
    END IF;
  END LOOP;
  CLOSE c_rooms;
  COMMIT;
  DROP TEMPORARY TABLE broadcast_rooms;
  SELECT v_count AS rooms;
END
