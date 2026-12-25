-- physics_subgame_leave: a seat left a location tied to a sub-thread: the
-- seat its holder now has there goes, unless it took part (chat lines,
-- reactions, mentions or orders: the database keeps history), or someone
-- else held it before them.
--
-- Access: none
-- Called by: physics_seat_place, physics_location_set, physics_location_delete
--   (inventory: werewolf/configure_physics_functions.php remove_player_from_loc)
-- Parameters: p_seat_id (the seat in the main game); p_subgame_id
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_subgame_leave`(
    IN p_seat_id int unsigned, IN p_subgame_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A seat left a location tied to a sub-thread: the seat its holder now has there goes, unless it took part (chat lines, reactions, mentions or orders: the database keeps history), or someone else held it before them.'
BEGIN
  DECLARE v_person int unsigned DEFAULT NULL;
  DECLARE v_seat int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_seat = NULL;
  SELECT p.user_id INTO v_person FROM Players p WHERE p.seat_id = p_seat_id ORDER BY p.holder_number DESC LIMIT 1;
  SELECT p.seat_id INTO v_seat FROM Players p
   WHERE p.game_id = p_subgame_id AND p.user_id = v_person AND p.holder_number = 1
     AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > 1)
   ORDER BY p.seat_id DESC LIMIT 1;
  IF v_seat IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM Chat_messages WHERE seat_id = v_seat)
     AND NOT EXISTS (SELECT 1 FROM Chat_reactions WHERE seat_id = v_seat)
     AND NOT EXISTS (SELECT 1 FROM Chat_mentions WHERE seat_id = v_seat)
     AND NOT EXISTS (SELECT 1 FROM Game_orders WHERE seat_id = v_seat) THEN
    CALL seat_delete_rows(v_seat);
    CALL live_event_add('game', p_subgame_id, NULL, NULL, NULL, NULL, NULL, NULL);
  END IF;
END
