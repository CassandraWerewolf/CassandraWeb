-- games_moderated_by: the games you moderate that haven't started ("My Stuff").
--
-- Access: player, staff, admin
-- Called by: GET /api/me/games (server/src/api/routes/games.ts)
--   (inventory: werewolf/mystuff.php)
-- Parameters: p_user_id
-- Returns: one row per game: id, thread_id, title, status ('Sign-up',
--   'Scheduled' or 'Unknown'), start_date; by status in that order, then
--   start date, then id
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `games_moderated_by`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The games you moderate that haven''t started ("My Stuff").'
BEGIN
  SELECT g.id, g.thread_id, g.title, g.status, g.start_date
    FROM Games g
    JOIN Moderators m ON m.game_id = g.id AND m.user_id = p_user_id
   WHERE g.status IN ('Sign-up', 'Scheduled', 'Unknown')
   ORDER BY FIELD(g.status, 'Sign-up', 'Scheduled', 'Unknown'), g.start_date, g.id;
END
