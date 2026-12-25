-- ranks_played: every player ranked by games played.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/ranks (server/src/api/routes/players.ts)
--   (inventory: werewolf/ranks.php, show_ranks.php; view:Users_game_ranks)
-- Parameters: none
-- Returns: one row per player with a game, by rank, then name: id, name,
--   games (numbered games In Progress or Finished), rank (ties share one)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `ranks_played`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every player ranked by games played.'
BEGIN
  SELECT r.user_id AS id, r.name, r.games_played AS games, r.`rank`
    FROM Users_game_ranks r
   ORDER BY r.`rank`, r.name, r.user_id;
END
