-- chat_rooms_delete: a moderator deletes chat rooms of the game, with
-- everything in them.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/rooms/delete (inventory:
--   werewolf/configure_chat_functions.php delete_chat_room, the page's
--   "Delete Selected Rooms"; rpc:delete_chat_room)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_rooms: a JSON
--   array of room ids (at least one)
-- Returns: one row: deleted (how many rooms)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   bad_chat_value (not a list of ids); room_not_found (one isn't this
--   game's: nothing is deleted)
--
-- As today (Todd, 2026-12-24): a room goes with its messages. The rows are
-- deleted here, children first, as game_delete_rows does (the Chat_rooms_bd
-- trigger stays for hand edits). New: the links to the rooms are cleared
-- first (a seat's mod chat, a physics location's room, items and item
-- templates); the old trigger left them pointing at nothing (982 mod chat
-- links on the VM before rebuild migration 13). The people who could see a
-- room are told on the live stream before it goes.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_rooms_delete`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_rooms longtext)
  COMMENT 'A moderator deletes chat rooms of the game, with everything in them.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator deletes chat rooms of the game, with everything in them.'
BEGIN
  DECLARE v_count int unsigned;
  DECLARE v_room int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_rooms CURSOR FOR SELECT id FROM rooms_to_delete ORDER BY id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS rooms_to_delete;
    RESIGNAL;
  END;

  IF p_rooms IS NULL OR JSON_VALID(p_rooms) = 0 OR JSON_TYPE(p_rooms) <> 'ARRAY' OR JSON_LENGTH(p_rooms) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS rooms_to_delete;
  CREATE TEMPORARY TABLE rooms_to_delete (id int unsigned NOT NULL PRIMARY KEY);
  INSERT IGNORE INTO rooms_to_delete (id)
    SELECT j.id FROM JSON_TABLE(p_rooms, '$[*]' COLUMNS (id bigint PATH '$')) j WHERE j.id IS NOT NULL;
  SET v_count = (SELECT COUNT(*) FROM rooms_to_delete);
  IF v_count <> JSON_LENGTH(p_rooms) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  IF (SELECT COUNT(*) FROM Chat_rooms r JOIN rooms_to_delete d ON d.id = r.id WHERE r.game_id = p_game_id) <> v_count THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room_not_found';
  END IF;
  SELECT COUNT(*) INTO v_count FROM Chat_rooms r JOIN rooms_to_delete d ON d.id = r.id FOR UPDATE;

  OPEN c_rooms;
  each_room: LOOP
    SET v_done = 0;
    FETCH c_rooms INTO v_room;
    IF v_done THEN LEAVE each_room; END IF;
    CALL chat_setup_notify(p_game_id, v_room, NULL, 0);
  END LOOP;
  CLOSE c_rooms;

  UPDATE Seats SET modchat_id = NULL WHERE modchat_id IN (SELECT id FROM rooms_to_delete);
  UPDATE Locations SET room_id = NULL WHERE room_id IN (SELECT id FROM rooms_to_delete);
  UPDATE Items SET room_id = NULL WHERE room_id IN (SELECT id FROM rooms_to_delete);
  UPDATE Item_templates SET room_id = NULL WHERE room_id IN (SELECT id FROM rooms_to_delete);

  DELETE FROM Chat_thread_reads WHERE room_id IN (SELECT id FROM rooms_to_delete);
  DELETE x FROM Chat_message_edits x JOIN Chat_messages m ON m.id = x.message_id JOIN rooms_to_delete d ON d.id = m.room_id;
  DELETE x FROM Chat_reactions x JOIN Chat_messages m ON m.id = x.message_id JOIN rooms_to_delete d ON d.id = m.room_id;
  DELETE x FROM Chat_mentions x JOIN Chat_messages m ON m.id = x.message_id JOIN rooms_to_delete d ON d.id = m.room_id;
  DELETE FROM Chat_reads WHERE room_id IN (SELECT id FROM rooms_to_delete);
  DELETE FROM Push_room_state WHERE room_id IN (SELECT id FROM rooms_to_delete);
  DELETE FROM Chat_users WHERE room_id IN (SELECT id FROM rooms_to_delete);
  DELETE FROM Chat_former_places WHERE room_id IN (SELECT id FROM rooms_to_delete);
  DELETE FROM Chat_messages WHERE room_id IN (SELECT id FROM rooms_to_delete) ORDER BY id DESC;
  DELETE FROM Chat_rooms WHERE id IN (SELECT id FROM rooms_to_delete);
  COMMIT;
  DROP TEMPORARY TABLE rooms_to_delete;
  SELECT v_count AS deleted;
END
