-- physics_seat_place: put a seat in a location, move it, or take it out of
-- the world, with what follows: its location's chat room (left with "X has
-- left <place>", entered with "X has entered <place>"; nothing when both
-- places share a room), its mod chat told where it is now, and a sub-thread
-- seat for a location tied to one.
--
-- Access: none
-- Called by: physics_seat_set (and phase 6's move processing)
--   (inventory: werewolf/configure_physics_functions.php
--   remove_player_from_loc, add_player_to_loc, travel_through_exit)
-- Parameters: p_game_id; p_seat_id (a seat of the game); p_loc_id (a
--   location of the game, or NULL: nowhere). The caller has checked both.
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_seat_place`(
    IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_loc_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Put a seat in a location, move it, or take it out of the world, with what follows: its location''s chat room (left with "X has left <place>", entered with "X has entered <place>"; nothing when both places share a room), its mod chat told where it is now, and a sub-thread seat for a location tied to one.'
BEGIN
  DECLARE v_old int unsigned DEFAULT NULL;
  DECLARE v_old_room, v_old_sub, v_new_room, v_new_sub, v_modchat int unsigned DEFAULT NULL;
  DECLARE v_old_name, v_new_name varchar(60) DEFAULT NULL;
  DECLARE v_new_desc mediumtext DEFAULT NULL;
  DECLARE v_same_room tinyint DEFAULT 0;
  DECLARE v_who text;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  SELECT s.loc_id, s.modchat_id INTO v_old, v_modchat FROM Seats s WHERE s.id = p_seat_id FOR UPDATE;
  IF NOT (v_old <=> p_loc_id) THEN
    SELECT l.room_id, l.subgame_id, l.name INTO v_old_room, v_old_sub, v_old_name FROM Locations l WHERE l.id = v_old;
    SELECT l.room_id, l.subgame_id, l.name, l.description INTO v_new_room, v_new_sub, v_new_name, v_new_desc
      FROM Locations l WHERE l.id = p_loc_id;
    SET v_same_room = v_old_room IS NOT NULL AND v_old_room <=> v_new_room;
    SET v_who = physics_html(physics_seat_name(p_seat_id));

    UPDATE Seats SET loc_id = p_loc_id WHERE id = p_seat_id;

    IF v_old IS NOT NULL THEN
      IF v_old_sub IS NOT NULL AND NOT (v_old_sub <=> v_new_sub) THEN
        CALL physics_subgame_leave(p_seat_id, v_old_sub);
      END IF;
      IF NOT v_same_room THEN
        CALL physics_room_close(p_game_id, p_seat_id, v_old_room, CONCAT(v_who, ' has left ', physics_html(v_old_name)));
      END IF;
    END IF;

    IF p_loc_id IS NOT NULL THEN
      CALL physics_notice(p_game_id, v_modchat,
        CONCAT('Current Location: <b>', physics_html(v_new_name), '</b>', IF(COALESCE(v_new_desc, '') = '', '', CONCAT('<br />', v_new_desc))));
      IF v_new_sub IS NOT NULL AND NOT (v_old_sub <=> v_new_sub) THEN
        CALL physics_subgame_enter(p_seat_id, v_new_sub);
      END IF;
      IF NOT v_same_room THEN
        CALL physics_room_open(p_game_id, p_seat_id, v_new_room, NULL, NULL, CONCAT(v_who, ' has entered ', physics_html(v_new_name)));
      END IF;
    END IF;
  END IF;
END
