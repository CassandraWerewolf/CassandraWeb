-- collector_rescan: make the collector fetch a game's thread in its next
-- round, whatever its schedule.
--
-- Access: jobs
-- Called by: the jobs CLI, `rescan <game>` (server/src/jobs/cli.ts)
--   (inventory: bin/force_scan.sh)
-- Parameters: p_game_id
-- Returns: one row: slots (1 when the game has a collection slot, else 0)
-- Errors: none
--
-- As bin/force_scan.sh: clears the slot's last collection time. The scan
-- still starts after the last post it read (Games.votes_scanned_to); to scan
-- a game again from its first post, use collector_reset_game.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `collector_rescan`(IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  UPDATE Post_collect_slots SET last_dumped = NULL WHERE game_id = p_game_id;
  SELECT ROW_COUNT() AS slots;
END
