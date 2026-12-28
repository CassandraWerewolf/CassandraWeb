-- votes_scan_game: what the vote scanner needs to know about one game.
--
-- Access: jobs
-- Called by: the jobs service's vote scan (server/src/jobs/votes.ts)
--   (inventory: bin/collect_posts_fast.sh, bin/scan_posts_for_votes.pl,
--   bin/insert_votes_db.pl)
-- Parameters: p_game_id
-- Returns: one row:
--   game_id, number, status
--   auto_vt           'No' (no vote counter), 'lhv' or 'lhlv'
--   vote_by_alias, allow_nightfall, allow_nolynch   'Yes' or 'No'
--   phase, day        where the game stands now
--   phys_reset_moves  'none', 'dawn' or 'dusk'
--   votes_scanned_to  the last post already scanned; NULL: none yet
--   updated_tally     1: a tally waits to be posted (a dusk, a tally request,
--                     a moderator's recount, or a post that failed)
-- Errors: game_not_found
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `votes_scan_game`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'What the vote scanner needs to know about one game.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  SELECT g.id AS game_id, g.number, g.status, g.auto_vt, g.vote_by_alias, g.allow_nightfall, g.allow_nolynch,
         g.phase, g.day, g.phys_reset_moves, g.votes_scanned_to, g.updated_tally
    FROM Games g
   WHERE g.id = p_game_id;
END
