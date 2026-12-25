-- physics_seat_name: the name physics notices use for a seat: its alias when
-- the game shows physics by alias (Games.phys_by_alias) and the seat has
-- one, else its holder now.
--
-- Access: none
-- Called by: physics_room_open, physics_room_close, physics_item_give
--   (inventory: werewolf/configure_physics_functions.php get_alias)
-- Parameters: p_seat_id
-- Returns: the name (plain text)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `physics_seat_name`(p_seat_id int unsigned)
  RETURNS varchar(100)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The name physics notices use for a seat: its alias when the game shows physics by alias (Games.phys_by_alias) and the seat has one, else its holder now.'
BEGIN
  DECLARE v_name varchar(100) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  SELECT NULLIF(s.player_alias, '') INTO v_name
    FROM Seats s JOIN Games g ON g.id = s.game_id
   WHERE s.id = p_seat_id AND g.phys_by_alias = 'Yes'
     AND CAST(COALESCE(s.player_alias, '') AS BINARY) <> '<!-- invis -->';
  IF v_name IS NULL THEN
    SELECT u.name INTO v_name
      FROM Players p JOIN Users u ON u.id = p.user_id
     WHERE p.seat_id = p_seat_id
     ORDER BY p.holder_number DESC LIMIT 1;
  END IF;
  RETURN COALESCE(v_name, '');
END
