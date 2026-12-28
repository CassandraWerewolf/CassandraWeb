-- live_typing_name: the name and color "is typing" shows for a user in a
-- room, if they may show as typing there now.
--
-- Access: player, staff, admin
-- Called by: POST /api/live/typing (server/src/live/routes.ts)
-- Parameters: p_user_id, p_room_id
-- Returns: one row: name (the alias in this room, else the user name, as
--   their message would show), color
-- Errors: the post refusals (chat_post_refusal: not_member, room_locked,
--   you_locked, window_closed, game_finished, game_not_started);
--   hidden_member (a hidden member never shows as typing)
--
-- Only someone who may post now: typing can't tell anyone more than a
-- message would. Nothing is recorded: the API passes it on and forgets it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `live_typing_name`(IN p_user_id int unsigned, IN p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The name and color "is typing" shows for a user in a room, if they may show as typing there now.'
BEGIN
  DECLARE v_refusal varchar(20);
  DECLARE v_name varchar(100);
  DECLARE v_color varchar(7);
  SET v_refusal = chat_post_refusal(p_user_id, p_room_id);
  IF v_refusal IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_refusal;
  END IF;
  SELECT COALESCE(cu.alias, u.name), cu.color INTO v_name, v_color
    FROM Chat_users cu JOIN Users u ON u.id = p_user_id
   WHERE cu.room_id = p_room_id AND cu.id = chat_place_id(p_user_id, p_room_id);
  IF CAST(v_name AS BINARY) <=> '<!-- invis -->' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'hidden_member';
  END IF;
  SELECT v_name AS name, v_color AS color;
END
