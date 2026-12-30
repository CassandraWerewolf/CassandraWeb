-- chat_messages: a chat room's main flow (no thread replies: see
-- chat_thread_messages) that the logged-in user may read, oldest first.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms/:room/messages (server/src/api/routes/chat.ts), the live stream (
--   step 4.7) (inventory: werewolf/php/chat_rules.php chat_window_messages,
--   werewolf/api/_chat.php chat_api_message, werewolf/api/chat_messages.php)
-- Parameters: p_user_id, p_room_id; p_after_id: only messages with a higher
--   id (NULL or 0: from the first); p_before_id: only messages with a lower
--   id (NULL: no bound); p_limit: the newest p_limit of them (NULL: all)
-- Returns: one row per message, by id:
--   id, post_time, message (stored as cleaned HTML)
--   sender         'me' (you typed it), 'cassandra' (her notices) or 'player'
--   author_name    the alias of the place it was posted from (the seat's
--                  place for a line from a seat, else the author's own), else
--                  the name of the person who typed it (Todd, 2026-12-23: a
--                  replacement's lines show the replacement's name, the earlier
--                  player's lines theirs); NULL for a hidden place. A place
--                  a moderator removed keeps its alias and color here
--                  (Chat_former_places, chat_place_delete) until the seat or
--                  person gets a place in the room again
--   author_color   that place's color ('#000000' when there is none, as for
--                  Cassandra)
--   avatar         the author's BGG avatar file (Bio.avatar), only when they
--                  post under their own name and aren't Cassandra: never under
--                  an alias or hidden, where a picture would show who it is
--   reply_to_id, reply_to_available, reply_to_author, reply_to_message,
--   reply_count, last_reply_at, reactions, mentions_me: see chat_message_rows
-- Errors: not_allowed (no such room, or you may not read it)
--
-- Only messages inside your read window (chat_read_window): a member reads
-- from their open time to their close time (or now), both seconds included;
-- a moderator who isn't a member, and anyone once the game is Finished,
-- reads the whole room. No user ids leave the database.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_messages`(
    IN p_user_id int unsigned, IN p_room_id int unsigned,
    IN p_after_id int unsigned, IN p_before_id int unsigned, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A chat room''s main flow (no thread replies: see chat_thread_messages) that the logged-in user may read, oldest first.'
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  CALL chat_message_rows(p_user_id, p_room_id, NULL, v_from, v_until,
    perm_can_edit_game(p_user_id, v_game_id), perm_effective_status(v_game_id) <=> 'Finished',
    p_after_id, p_before_id, p_limit);
END
