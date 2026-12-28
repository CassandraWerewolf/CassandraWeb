-- collector_rescan: make the collector fetch a game's thread in its next
-- round, whatever its schedule.
--
-- Access: jobs
-- Called by: the jobs CLI, `rescan <game>` (server/src/jobs/cli.ts)
--   (inventory: bin/force_scan.sh)
-- Parameters: p_game_id
-- Returns: one row: queued (1 when the game has a thread to fetch, else 0)
-- Errors: game_not_found
--
-- As bin/force_scan.sh, which cleared the slot's last collection time: a
-- running game's posts_collected_at is cleared; a game that has stopped
-- running gets one last collection (rebuild migration 29). The scan still
-- starts after the last post it read (Games.votes_scanned_to); to scan a game
-- again from its first post, use collector_reset_game.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `collector_rescan`(IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Make the collector fetch a game''s thread in its next round, whatever its schedule.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  UPDATE Games g LEFT JOIN Games p ON p.id = g.parent_game_id
     SET g.posts_collected_at = IF(g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND p.status <=> 'In Progress'), NULL, NOW())
   WHERE g.id = p_game_id;
  SELECT CAST(COALESCE(thread_id, 0) <> 0 AS UNSIGNED) AS queued FROM Games WHERE id = p_game_id;
END
