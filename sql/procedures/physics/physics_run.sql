-- physics_run: the jobs service's scheduled physics run for one game and
-- one kind of order. It claims the run first: the schedule's last_run moves
-- from what the service saw to the time slot it worked out, so the same
-- slot never runs twice. Orders are carried out only while the game (a
-- sub-thread: its main game) is In Progress.
--
-- Access: jobs
-- Called by: server/src/jobs/physics.ts physicsRound (inventory:
--   werewolf/process_physics.php)
-- Parameters: p_game_id; p_type: 'item' or 'movement'; p_slot: the time
--   slot this run is for; p_seen: the last_run the service read (NULL: never)
-- Returns: one row: claimed (0: someone else ran it, or the schedule
--   changed), done, refused
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_run`(
    IN p_game_id int unsigned, IN p_type varchar(10), IN p_slot datetime, IN p_seen datetime)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The jobs service''s scheduled physics run for one game and one kind of order. It claims the run first: the schedule''s last_run moves from what the service saw to the time slot it worked out, so the same slot never runs twice. Orders are carried out only while the game (a sub-thread: its main game) is In Progress.'
BEGIN
  DECLARE v_found int unsigned DEFAULT NULL;
  DECLARE v_claimed tinyint DEFAULT 0;
  DECLARE v_done, v_refused int DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT id INTO v_found FROM Games WHERE id = p_game_id FOR UPDATE;
  IF v_found IS NOT NULL AND p_type IN ('item', 'movement') AND p_slot IS NOT NULL THEN
    UPDATE Physics_processing SET last_run = p_slot
     WHERE game_id = p_game_id AND type = p_type AND frequency <> 'immediate'
       AND last_run <=> p_seen AND NOT (last_run <=> p_slot);
    SET v_claimed = ROW_COUNT() > 0;
    IF v_claimed AND perm_effective_status(p_game_id) <=> 'In Progress' THEN
      CALL physics_process(p_game_id, p_type, v_done, v_refused);
    END IF;
  END IF;
  COMMIT;
  SELECT v_claimed AS claimed, v_done AS done, v_refused AS refused;
END
