-- physics_schedules: the scheduled physics runs the jobs service looks at
-- each round: those of games (a sub-thread: its main game) In Progress,
-- not 'immediate' (those run in the request). Items come before moves in
-- each game (Todd, 2026-12-25).
--
-- Access: jobs
-- Called by: server/src/jobs/physics.ts physicsRound (inventory:
--   werewolf/process_physics.php)
-- Parameters: none
-- Returns: rows: game_id, type ('item', 'movement'), frequency, minute,
--   hour, last_run
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_schedules`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The scheduled physics runs the jobs service looks at each round: those of games (a sub-thread: its main game) In Progress, not ''immediate'' (those run in the request). Items come before moves in each game (Todd, 2026-12-25).'
BEGIN
  SELECT pp.game_id, pp.type, pp.frequency, pp.minute, pp.hour,
         DATE_FORMAT(pp.last_run, '%Y-%m-%d %H:%i:%s') AS last_run
    FROM Physics_processing pp
   WHERE pp.frequency <> 'immediate' AND perm_effective_status(pp.game_id) <=> 'In Progress'
   ORDER BY pp.game_id, pp.type = 'movement', pp.id;
END
