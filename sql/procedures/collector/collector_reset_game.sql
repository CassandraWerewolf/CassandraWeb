-- collector_reset_game: forget everything collected for a game, so the
-- collector fetches its thread and scans its votes again from the start.
--
-- Access: jobs
-- Called by: the jobs CLI, `reset-votes <game>` (server/src/jobs/cli.ts)
--   (inventory: bin/init_votes.sh)
-- Parameters: p_game_id
-- Returns: one row: posts, votes, tally, day_log (rows deleted), seats
--   (deaths cleared)
-- Errors: game_not_found
--
-- As bin/init_votes.sh, in one transaction and children first (rebuild
-- migration 16's foreign keys refused its first step): the game's votes,
-- tally, day log and posts are deleted; it goes back to night 0 with no
-- deaths; its scan place is cleared and the collector fetches the whole
-- thread in its next round (for a game that has stopped running, once).
-- Nothing else changes: orders, items and chat stay as they are.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `collector_reset_game`(IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Forget everything collected for a game, so the collector fetches its thread and scans its votes again from the start.'
BEGIN
  DECLARE v_found boolean DEFAULT FALSE;
  DECLARE v_votes int unsigned;
  DECLARE v_tally int unsigned;
  DECLARE v_day_log int unsigned;
  DECLARE v_posts int unsigned;
  DECLARE v_seats int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT TRUE INTO v_found FROM Games WHERE id = p_game_id FOR UPDATE;
  IF NOT v_found THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  DELETE FROM Votes WHERE game_id = p_game_id;
  SET v_votes = ROW_COUNT();
  DELETE FROM Tally WHERE game_id = p_game_id;
  SET v_tally = ROW_COUNT();
  DELETE FROM Game_day_log WHERE game_id = p_game_id;
  SET v_day_log = ROW_COUNT();
  DELETE FROM Posts WHERE game_id = p_game_id;
  SET v_posts = ROW_COUNT();
  UPDATE Seats SET death_phase = NULL, death_day = NULL
   WHERE game_id = p_game_id AND (death_phase IS NOT NULL OR death_day IS NOT NULL);
  SET v_seats = ROW_COUNT();
  UPDATE Games SET phase = 'night', day = 0, votes_scanned_to = NULL WHERE id = p_game_id;
  -- Collect it in the next round: now if it runs, else one last time (migration 29).
  UPDATE Games g LEFT JOIN Games p ON p.id = g.parent_game_id
     SET g.posts_collected_at = IF(g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND p.status <=> 'In Progress'), NULL, NOW())
   WHERE g.id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;

  SELECT v_posts AS posts, v_votes AS votes, v_tally AS tally, v_day_log AS day_log, v_seats AS seats;
END
