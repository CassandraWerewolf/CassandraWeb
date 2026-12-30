-- game_other_posters: people who posted in the game's thread without a seat
-- in it, moderating it or being one of its guests (the game page's
-- "Non-Players who posted"; guests have their own list, game_guests).
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/seats (server/src/api/routes/game.ts)
--   (inventory: werewolf/show_game_stats.php)
-- Parameters: p_game_id
-- Returns: one row per person, by name: id, name, posts (in this game)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_other_posters`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'People who posted in the game''s thread without a seat in it, moderating it or being one of its guests (the game page''s "Non-Players who posted"; guests have their own list, game_guests).'
BEGIN
  SELECT u.id, u.name, COUNT(*) AS posts
    FROM Posts po
    JOIN Users u ON u.id = po.user_id
   WHERE po.game_id = p_game_id
     AND NOT EXISTS (SELECT 1 FROM Players p WHERE p.game_id = p_game_id AND p.user_id = po.user_id)
     AND NOT EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p_game_id AND m.user_id = po.user_id)
     AND NOT EXISTS (SELECT 1 FROM Guests gu WHERE gu.game_id = p_game_id AND gu.user_id = po.user_id)
   GROUP BY u.id, u.name
   ORDER BY u.name, u.id;
END
