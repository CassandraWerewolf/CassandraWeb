-- votes_nicknames: the players' nicknames a vote may use (was bin/short.txt).
--
-- Access: jobs
-- Called by: the jobs service's vote scan (server/src/jobs/votes.ts)
--   (inventory: bin/short.txt)
-- Parameters: none
-- Returns: one row per nickname, in the file's old order (id):
--   nickname  lower case
--   name      the player's user name
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `votes_nicknames`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The players'' nicknames a vote may use (was bin/short.txt).'
BEGIN
  SELECT n.nickname, u.name
    FROM Vote_nicknames n JOIN Users u ON u.id = n.user_id
   ORDER BY n.id;
END
