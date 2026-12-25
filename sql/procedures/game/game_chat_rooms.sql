-- game_chat_rooms: one game's chat rooms that the logged-in user may read:
-- every room once the game is Finished (the chat archive), all of them for
-- its editors, else the rooms they have a place in.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/chat/rooms (server/src/api/routes/game.ts)
--   (inventory: werewolf/game_chat.php's room list)
-- Parameters: p_user_id: the logged-in user; p_game_id
-- Returns: one row per room, by name: id, name, member (1 when you have a
--   place in it), messages (main-flow messages in it) and last_message_at:
--   only once the game is Finished or for its editors, who read the whole
--   room; NULL for a member of a running game (a closed read window must not
--   show that a room is still busy: no presence; the chat list gives members
--   their unread counts inside their window)
-- Errors: none
--
-- Reading a room is chat_messages' job, with each reader's window (5.1).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_chat_rooms`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'One game''s chat rooms that the logged-in user may read: every room once the game is Finished (the chat archive), all of them for its editors, else the rooms they have a place in.'
BEGIN
  DECLARE v_whole boolean DEFAULT perm_effective_status(p_game_id) <=> 'Finished' OR perm_can_edit_game(p_user_id, p_game_id);
  SELECT r.id, r.name, chat_place_id(p_user_id, r.id) IS NOT NULL AS member,
         IF(v_whole, (SELECT COUNT(*) FROM Chat_messages m WHERE m.room_id = r.id AND m.thread_root_id IS NULL), NULL) AS messages,
         IF(v_whole, (SELECT MAX(m.post_time) FROM Chat_messages m WHERE m.room_id = r.id AND m.thread_root_id IS NULL), NULL) AS last_message_at
    FROM Chat_rooms r
   WHERE r.game_id = p_game_id AND perm_can_read_chat_room(p_user_id, r.id)
   ORDER BY r.name, r.id;
END
