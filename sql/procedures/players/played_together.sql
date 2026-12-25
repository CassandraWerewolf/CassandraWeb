-- played_together: the Finished games two players both played in.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id/played-with?with= (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_played_with.php)
-- Parameters: p_player_id, p_other_id
-- Returns: one row per game, by number: id, number, title, thread_id
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `played_together`(
  IN p_player_id int unsigned,
  IN p_other_id int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The Finished games two players both played in.'
BEGIN
  SELECT g.id, g.number, g.title, g.thread_id
    FROM Games g
   WHERE g.status = 'Finished'
     AND EXISTS (SELECT 1 FROM Players_all a WHERE a.game_id = g.id AND a.user_id = p_player_id)
     AND EXISTS (SELECT 1 FROM Players_all b WHERE b.game_id = g.id AND b.user_id = p_other_id)
   ORDER BY g.number, g.id;
END
