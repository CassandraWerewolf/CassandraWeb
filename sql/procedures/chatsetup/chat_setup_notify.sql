-- chat_setup_notify: tell the people whose view of a room changed, through
-- the live outbox (kind 'room', one row per person, for their own tabs only).
--
-- Access: none
-- Called by: chat_mod_chats, chat_pair_chats, chat_place_add, chat_place_lock,
--   chat_place_remove, chat_place_reset, chat_place_set, chat_place_window,
--   chat_room_create, chat_room_lock, chat_room_reset, chat_room_set,
--   chat_rooms_delete, game_set_guests, physics_import, physics_room_check,
--   physics_room_close and physics_room_open, inside their transactions, after the change (before
--   it, for a place that is removed or a room that is deleted)
-- Parameters: p_game_id, p_room_id; p_place_id: one place (its holder now, or
--   its person), or NULL for every place of the room; p_keep_room: 0 to leave
--   the room id out of the rows (a room about to be deleted: the outbox's key
--   to Chat_rooms would delete them with it)
-- Returns: nothing
-- Errors: none
--
-- Never a public 'game' row: everyone being told "game X changed" when a
-- moderator quietly adds someone to a secret room would be the presence leak
-- the plan forbids. The game's moderators are always told (their setup and
-- chat screens show every room).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_notify`(
    IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned, IN p_keep_room tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Tell the people whose view of a room changed, through the live outbox (kind ''room'', one row per person, for their own tabs only).'
BEGIN
  INSERT INTO Live_events (kind, game_id, room_id, user_id)
  SELECT 'room', p_game_id, IF(p_keep_room, p_room_id, NULL), who.user_id
    FROM (
      SELECT m.user_id FROM Moderators m WHERE m.game_id = p_game_id
      UNION
      SELECT COALESCE(cu.user_id, p.user_id)
        FROM Chat_users cu
        LEFT JOIN Players p ON p.seat_id = cu.seat_id
             AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)
       WHERE cu.room_id = p_room_id AND (p_place_id IS NULL OR cu.id = p_place_id)
    ) who
   WHERE who.user_id IS NOT NULL;
END
