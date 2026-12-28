-- physics_seat_has_room: whether a seat may take one more item: it holds
-- fewer than its own item limit, else the game's (none set: always).
--
-- Access: none
-- Called by: physics_item_apply (inventory:
--   werewolf/configure_physics_functions.php process_item_order, $can_hold)
-- Parameters: p_seat_id
-- Returns: 1 or 0
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `physics_seat_has_room`(p_seat_id int unsigned)
  RETURNS tinyint
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether a seat may take one more item: it holds fewer than its own item limit, else the game''s (none set: always).'
BEGIN
  DECLARE v_limit int DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_limit = NULL;
  SELECT COALESCE(s.phys_item_limit, g.phys_item_limit) INTO v_limit
    FROM Seats s JOIN Games g ON g.id = s.game_id WHERE s.id = p_seat_id;
  RETURN v_limit IS NULL OR (SELECT COUNT(*) FROM Items WHERE seat_id = p_seat_id) < v_limit;
END
