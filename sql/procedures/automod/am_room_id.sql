-- am_room_id: the chat room an automod change names.
--
-- Access: none
-- Called by: am_step_apply
-- Parameters: p_game_id (Games.id); p_key: 'mod:<seat id>' (the seat's
--   moderator chat) or 'name:<room name>' (the game's newest room of that name:
--   a group's room, or Dead Chat)
-- Returns: the room's id; NULL when there is none
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_room_id`(p_game_id int unsigned, p_key varchar(200))
  RETURNS int unsigned
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The chat room an automod change names (mod:<seat> or name:<room>)'
BEGIN
  IF p_key LIKE 'mod:%' THEN
    RETURN (SELECT s.modchat_id FROM Seats s WHERE s.game_id = p_game_id AND s.id = CAST(SUBSTRING(p_key, 5) AS UNSIGNED));
  ELSEIF p_key LIKE 'name:%' THEN
    RETURN (SELECT r.id FROM Chat_rooms r WHERE r.game_id = p_game_id AND r.name = SUBSTRING(p_key, 6) ORDER BY r.id DESC LIMIT 1);
  END IF;
  RETURN NULL;
END
