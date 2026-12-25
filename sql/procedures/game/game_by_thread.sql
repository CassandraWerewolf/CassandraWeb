-- game_by_thread: the game a BGG thread number belongs to, for the web
-- address /game/N (decision 5.1 b: the API addresses games by id).
--
-- Access: player, staff, admin
-- Called by: GET /api/threads/:thread (server/src/api/routes/game.ts)
--   (inventory: every old game page's `where thread_id=?`)
-- Parameters: p_thread_id
-- Returns: one row (id), or none for an unknown thread
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_by_thread`(IN p_thread_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game a BGG thread number belongs to, for the web address /game/N (decision 5.1 b: the API addresses games by id).'
BEGIN
  SELECT g.id FROM Games g WHERE g.thread_id = p_thread_id;
END
