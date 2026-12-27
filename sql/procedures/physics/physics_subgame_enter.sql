-- physics_subgame_enter: a seat came into a location tied to a sub-thread:
-- its holder now gets a seat in that sub-thread, unless they hold one there
-- already (Todd, 2026-12-25: built, fixed; the old code swapped the two ids).
--
-- Access: none
-- Called by: physics_location_sync and physics_seat_place (inventory:
--   werewolf/configure_physics_functions.php add_player_to_loc)
-- Parameters: p_seat_id (the seat in the main game); p_subgame_id
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_subgame_enter`(
    IN p_seat_id int unsigned, IN p_subgame_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A seat came into a location tied to a sub-thread: its holder now gets a seat in that sub-thread, unless they hold one there already (Todd, 2026-12-25: built, fixed; the old code swapped the two ids).'
BEGIN
  DECLARE v_person int unsigned DEFAULT NULL;
  DECLARE v_seat int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_person = NULL;
  SELECT p.user_id INTO v_person FROM Players p WHERE p.seat_id = p_seat_id ORDER BY p.holder_number DESC LIMIT 1;
  IF v_person IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM Players p
        WHERE p.game_id = p_subgame_id AND p.user_id = v_person
          AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)) THEN
    INSERT INTO Seats (game_id) VALUES (p_subgame_id);
    SET v_seat = LAST_INSERT_ID();
    INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (v_seat, p_subgame_id, v_person, 1);
    CALL live_event_add('game', p_subgame_id, NULL, NULL, NULL, NULL, NULL, NULL);
  END IF;
END
