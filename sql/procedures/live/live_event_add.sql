-- live_event_add: record that something a live page shows has changed, for
-- the live stream (GET /api/live, server/src/live).
--
-- Access: none
-- Called by: chat_post, chat_edit, chat_react, chat_hide, chat_mark_read,
--   chat_mark_all_read, chat_thread_mark_read, order_submit, order_set_lock,
--   order_setup_set (inside their transactions)
-- Parameters: p_kind (Live_events.kind); p_game_id, p_room_id, p_root_id,
--   p_message_id, p_order_id, p_seat_id, p_user_id: the ids it concerns (NULL
--   when not)
-- Returns: nothing
-- Errors: none
--
-- Called inside the change's own transaction, so the event exists exactly
-- when the change does. Only ids: what each viewer may see is fetched later,
-- as that viewer (live_message, live_order_for).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `live_event_add`(
    IN p_kind varchar(12), IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_root_id int unsigned,
    IN p_message_id int unsigned, IN p_order_id int unsigned, IN p_seat_id int unsigned, IN p_user_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Record that something a live page shows has changed, for the live stream (GET /api/live, server/src/live).'
BEGIN
  INSERT INTO Live_events (kind, game_id, room_id, root_id, message_id, order_id, seat_id, user_id)
  VALUES (p_kind, p_game_id, p_room_id, p_root_id, p_message_id, p_order_id, p_seat_id, p_user_id);
END
