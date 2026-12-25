-- physics_location_sync: after a location's room or sub-thread changed in
-- setup, the seats standing there lose the old one and get the new one, as
-- if they had walked out and back in.
--
-- Access: none
-- Called by: physics_location_save, physics_location_delete
-- Parameters: p_game_id, p_loc_id; p_old_room, p_old_sub (before the
--   change); the location row already holds the new values (or, for a
--   delete, the seats have already been told to leave: none are there)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_location_sync`(
    IN p_game_id int unsigned, IN p_loc_id int unsigned, IN p_old_room int unsigned, IN p_old_sub int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'After a location''s room or sub-thread changed in setup, the seats standing there lose the old one and get the new one, as if they had walked out and back in.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_room, v_sub int unsigned DEFAULT NULL;
  DECLARE v_name varchar(60);
  DECLARE v_who text;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_seats CURSOR FOR SELECT s.id FROM Seats s WHERE s.loc_id = p_loc_id ORDER BY s.id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  SELECT l.room_id, l.subgame_id, l.name INTO v_room, v_sub, v_name FROM Locations l WHERE l.id = p_loc_id;
  IF NOT (v_room <=> p_old_room AND v_sub <=> p_old_sub) THEN
    OPEN c_seats;
    each_seat: LOOP
      SET v_done = 0;
      FETCH c_seats INTO v_seat;
      IF v_done THEN LEAVE each_seat; END IF;
      SET v_who = physics_html(physics_seat_name(v_seat));
      IF NOT (v_sub <=> p_old_sub) THEN
        IF p_old_sub IS NOT NULL THEN
          CALL physics_subgame_leave(v_seat, p_old_sub);
        END IF;
        IF v_sub IS NOT NULL THEN
          CALL physics_subgame_enter(v_seat, v_sub);
        END IF;
      END IF;
      IF NOT (v_room <=> p_old_room) THEN
        CALL physics_room_close(p_game_id, v_seat, p_old_room, CONCAT(v_who, ' has left ', physics_html(v_name)));
        CALL physics_room_open(p_game_id, v_seat, v_room, NULL, NULL, CONCAT(v_who, ' has entered ', physics_html(v_name)));
      END IF;
    END LOOP;
    CLOSE c_seats;
  END IF;
END
