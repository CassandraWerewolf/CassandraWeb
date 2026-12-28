-- physics_item_resync: after an item's room changed in setup, the seat
-- holding it loses the old room and gets the new one, as if the item had
-- been handed back to it.
--
-- Access: none
-- Called by: physics_item_save, physics_template_save
-- Parameters: p_game_id, p_item_id (the row already holds the new values);
--   p_old_room, p_old_name (before the change)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_resync`(
    IN p_game_id int unsigned, IN p_item_id int unsigned, IN p_old_room int unsigned, IN p_old_name varchar(100))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'After an item''s room changed in setup, the seat holding it loses the old room and gets the new one, as if the item had been handed back to it.'
BEGIN
  DECLARE v_seat, v_room int unsigned DEFAULT NULL;
  DECLARE v_alias varchar(50);
  DECLARE v_color varchar(7);
  DECLARE v_name varchar(100);
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  SELECT i.seat_id, i.room_id, NULLIF(i.room_alias, ''), NULLIF(i.room_color, ''), i.name
    INTO v_seat, v_room, v_alias, v_color, v_name FROM Items i WHERE i.id = p_item_id;
  IF v_seat IS NOT NULL AND NOT (v_room <=> p_old_room) THEN
    CALL physics_room_close(p_game_id, v_seat, p_old_room,
      CONCAT(physics_html(physics_seat_name(v_seat)), ' no longer has ', physics_html(p_old_name)));
    CALL physics_room_open(p_game_id, v_seat, v_room, v_alias, v_color,
      CONCAT(physics_html(COALESCE(v_alias, physics_seat_name(v_seat))), ' has acquired ', physics_html(v_name)));
  END IF;
END
