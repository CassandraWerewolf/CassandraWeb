-- played_with_counts: everyone a player shared a Finished game with, and how
-- many games.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id/played-with (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_played_with.php, played_with_counts)
-- Parameters: p_player_id
-- Returns: one row per other player, most games first, then by name:
--   id, name, games
-- Errors: none
--
-- The player's games: Finished games where they held any seat (signed up or
-- replaced in). The others: Players_all in those games (each seat's holders
-- as the old page counted them). The old list included the player.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `played_with_counts`(IN p_player_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Everyone a player shared a Finished game with, and how many games.'
BEGIN
  SELECT u.id, u.name, COUNT(*) AS games
    FROM Players_all pa
    JOIN Users u ON u.id = pa.user_id
   WHERE pa.user_id <> p_player_id
     AND pa.game_id IN (SELECT p.game_id FROM Players p JOIN Games g ON g.id = p.game_id
                         WHERE p.user_id = p_player_id AND g.status = 'Finished')
   GROUP BY u.id, u.name
   ORDER BY games DESC, u.name, u.id;
END
