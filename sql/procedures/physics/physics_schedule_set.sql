-- physics_schedule_set: when the jobs service processes a game's item and
-- move orders (phase 6). Each kind is set, changed or switched off.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/physics/schedule (inventory:
--   werewolf/configure_physics_functions.php submit_schedule_physics)
-- Parameters: p_user_id (the logged-in user), p_game_id; for items
--   (p_item_frequency, p_item_minute, p_item_hour), then movement
--   (p_move_frequency, p_move_minute, p_move_hour): frequency ('7daily',
--   '5daily' (weekdays), 'hourly', '2hourly', '30mins', '15mins',
--   'immediate'; NULL: off), minute (0-59), hour (0-23; daily runs only,
--   NULL otherwise)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   bad_physics_value
--
-- A new schedule starts counting from now (last_run), as the old page did.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_schedule_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned,
    IN p_item_frequency varchar(10), IN p_item_minute int, IN p_item_hour int,
    IN p_move_frequency varchar(10), IN p_move_minute int, IN p_move_hour int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'When the jobs service processes a game''s item and move orders (phase 6). Each kind is set, changed or switched off.'
BEGIN
  DECLARE v_i tinyint DEFAULT 0;
  DECLARE v_type varchar(10);
  DECLARE v_frequency varchar(10);
  DECLARE v_minute, v_hour int;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  WHILE v_i < 2 DO
    IF v_i = 0 THEN
      SET v_type = 'item', v_frequency = p_item_frequency, v_minute = p_item_minute, v_hour = p_item_hour;
    ELSE
      SET v_type = 'movement', v_frequency = p_move_frequency, v_minute = p_move_minute, v_hour = p_move_hour;
    END IF;
    IF v_frequency IS NULL THEN
      DELETE FROM Physics_processing WHERE game_id = p_game_id AND type = v_type;
    ELSE
      IF v_frequency NOT IN ('7daily', '5daily', 'hourly', '2hourly', '30mins', '15mins', 'immediate')
         OR v_minute IS NULL OR v_minute NOT BETWEEN 0 AND 59
         OR (v_frequency IN ('7daily', '5daily') AND (v_hour IS NULL OR v_hour NOT BETWEEN 0 AND 23))
         OR (v_frequency NOT IN ('7daily', '5daily') AND v_hour IS NOT NULL) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_physics_value';
      END IF;
      IF EXISTS (SELECT 1 FROM Physics_processing WHERE game_id = p_game_id AND type = v_type) THEN
        UPDATE Physics_processing SET frequency = v_frequency, minute = v_minute, hour = v_hour
         WHERE game_id = p_game_id AND type = v_type;
      ELSE
        INSERT INTO Physics_processing (game_id, type, frequency, minute, hour, last_run)
        VALUES (p_game_id, v_type, v_frequency, v_minute, v_hour, NOW());
      END IF;
    END IF;
    SET v_i = v_i + 1;
  END WHILE;
  COMMIT;
END
