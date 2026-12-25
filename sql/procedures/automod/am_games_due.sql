-- am_games_due: the automod games the jobs service looks at this round.
--
-- Access: jobs
-- Called by: the jobs service's automod task (server/src/jobs/automod.ts)
-- Parameters: p_game_id (NULL: every one; else only that game)
-- Returns: id, state (Games.automod_state), by id
-- Errors: none
--
-- Every automod game in Sign-up or In Progress that hasn't finished (the old
-- bin/automod.pl looked at every automod game not Finished).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_games_due`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The automod games the jobs round looks at (or one game)'
BEGIN
  SELECT g.id, g.automod_state AS state
    FROM Games g
   WHERE g.automod_id IS NOT NULL
     AND g.automod_state IS NOT NULL AND g.automod_state <> 'finished'
     AND g.status IN ('Sign-up', 'In Progress')
     AND (p_game_id IS NULL OR g.id = p_game_id)
   ORDER BY g.id;
END
