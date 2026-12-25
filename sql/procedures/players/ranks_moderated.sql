-- ranks_moderated: every moderator ranked by games moderated.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/ranks (server/src/api/routes/players.ts)
--   (inventory: werewolf/ranks.php, show_ranks.php; view:Users_modded_ranks)
-- Parameters: none
-- Returns: one row per moderator, by rank, then name: id, name, games
--   (numbered games In Progress or Finished; Cassandra's automod account
--   isn't ranked), rank (ties share one)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `ranks_moderated`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every moderator ranked by games moderated.'
BEGIN
  SELECT r.user_id AS id, r.name, r.games_moderated AS games, r.`rank`
    FROM Users_modded_ranks r
   ORDER BY r.`rank`, r.name, r.user_id;
END
