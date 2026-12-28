-- physics_exits_all: the "all exits" button: for each location, an exit
-- named after it that leads there from every other location. A location
-- that already has an exit of its name leading to it is skipped, so the
-- button can be pressed again after adding places.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/exits/all (inventory:
--   werewolf/configure_physics_functions.php submit_comb_exit)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row: created (exits made)
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed
--
-- The old button also linked each place to itself, and made a second set
-- when pressed again.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_exits_all`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The "all exits" button: for each location, an exit named after it that leads there from every other location. A location that already has an exit of its name leading to it is skipped, so the button can be pressed again after adding places.'
BEGIN
  DECLARE v_dest int unsigned;
  DECLARE v_name varchar(60);
  DECLARE v_exit int unsigned;
  DECLARE v_created int DEFAULT 0;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_locs CURSOR FOR
    SELECT l.id, l.name FROM Locations l
     WHERE l.game_id = p_game_id
       AND NOT EXISTS (SELECT 1 FROM Exits e JOIN Loc_exits le ON le.exit_id = e.id
                        WHERE e.game_id = p_game_id AND e.name = l.name AND le.loc_to_id = l.id)
     ORDER BY l.id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  OPEN c_locs;
  each_loc: LOOP
    SET v_done = 0;
    FETCH c_locs INTO v_dest, v_name;
    IF v_done THEN LEAVE each_loc; END IF;
    IF EXISTS (SELECT 1 FROM Locations WHERE game_id = p_game_id AND id <> v_dest) THEN
      INSERT INTO Exits (game_id, name, created) VALUES (p_game_id, v_name, NOW());
      SET v_exit = LAST_INSERT_ID(), v_created = v_created + 1;
      INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id)
      SELECT l.id, v_dest, v_exit FROM Locations l WHERE l.game_id = p_game_id AND l.id <> v_dest;
    END IF;
  END LOOP;
  CLOSE c_locs;
  COMMIT;
  SELECT v_created AS created;
END
