-- perm_record_game: the game a chat room or physics record belongs to.
--
-- Access: none
-- Called by: chat_read_window, perm_can_read_chat_room, perm_chat_room and
--   perm_record (inventory: werewolf/php/permissions.php, record_game_id)
-- Parameters: p_table: Chat_rooms, Locations, Exits, Items or Item_templates;
--   p_id
-- Returns: the game id, or 0 (another table, or no such record)
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_record_game`(p_table varchar(20), p_id int unsigned)
  RETURNS int unsigned
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game a chat room or physics record belongs to.'
BEGIN
  DECLARE v_game_id int unsigned DEFAULT NULL;
  IF p_id IS NULL THEN
    RETURN 0;
  END IF;
  -- The table names compare exactly, as PHP's in_array did.
  CASE CAST(p_table AS BINARY)
    WHEN 'Chat_rooms' THEN SET v_game_id = (SELECT t.game_id FROM Chat_rooms t WHERE t.id = p_id);
    WHEN 'Locations' THEN SET v_game_id = (SELECT t.game_id FROM Locations t WHERE t.id = p_id);
    WHEN 'Exits' THEN SET v_game_id = (SELECT t.game_id FROM Exits t WHERE t.id = p_id);
    WHEN 'Items' THEN SET v_game_id = (SELECT t.game_id FROM Items t WHERE t.id = p_id);
    WHEN 'Item_templates' THEN SET v_game_id = (SELECT t.game_id FROM Item_templates t WHERE t.id = p_id);
    ELSE SET v_game_id = NULL;
  END CASE;
  RETURN COALESCE(v_game_id, 0);
END
