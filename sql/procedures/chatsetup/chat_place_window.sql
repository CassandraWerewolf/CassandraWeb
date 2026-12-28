-- chat_place_window: a moderator sets what a member may read: the messages
-- posted between `open` and `close`.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/chat/setup/rooms/:room/places/:place/window
--   (inventory: werewolf/configure_chat_functions.php eye_player,
--   display_eye_dialog; configure_chat.php eye_submit; rpc:eye_player,
--   rpc:display_eye_dialog)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id,
--   p_place_id; p_mode: 'set' (p_open and p_close as given, BGG time; close
--   NULL: still open), 'open_now' (open from now, close cleared: the member
--   sees only what is posted from now on, as the old eye did) or 'close_now'
--   (close now, open kept)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; place_not_found; moderator_place; bad_window (no open
--   time, or close before open)
--
-- Changed on purpose (step 5.5, decision f): the old eye flipped whatever was
-- stored; this sets what is asked.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_window`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned,
    IN p_mode varchar(10), IN p_open datetime, IN p_close datetime)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator sets what a member may read: the messages posted between `open` and `close`.'
BEGIN
  DECLARE v_moderator tinyint;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_mode IS NULL OR p_mode NOT IN ('set', 'open_now', 'close_now')
     OR (p_mode = 'set' AND (p_open IS NULL OR p_close < p_open)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_window';
  END IF;
  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  CALL chat_setup_place(p_game_id, p_room_id, p_place_id, 'limits', v_moderator);
  IF p_mode = 'set' THEN
    UPDATE Chat_users SET `open` = p_open, `close` = p_close WHERE id = p_place_id;
  ELSEIF p_mode = 'open_now' THEN
    UPDATE Chat_users SET `open` = NOW(), `close` = NULL WHERE id = p_place_id;
  ELSE
    UPDATE Chat_users SET `open` = LEAST(`open`, NOW()), `close` = NOW() WHERE id = p_place_id;
  END IF;
  CALL chat_setup_notify(p_game_id, p_room_id, p_place_id, 1);
  COMMIT;
END
