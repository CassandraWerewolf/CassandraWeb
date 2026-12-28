-- votes_tally_posted: Cassandra's tally post went up; none is due until the
-- tally changes again.
--
-- Access: jobs
-- Called by: the jobs service's collector, after posting the tally (phase 6)
--   (inventory: bin/collect_posts_fast.sh)
-- Parameters: p_game_id
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `votes_tally_posted`(IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Cassandra''s tally post went up; none is due until the tally changes again.'
BEGIN
  UPDATE Games SET updated_tally = 0 WHERE id = p_game_id;
END
