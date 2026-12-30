-- game_guests: the game's guests (people the moderators let into chat rooms
-- without a seat, issue #68), with their posts in the game's thread: the game
-- page's "Guests".
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/seats (server/src/api/routes/game.ts)
-- Parameters: p_game_id
-- Returns: one row per guest, by name: id, name, posts (in this game; 0 when
--   none)
-- Errors: none
--
-- The list says nothing about which rooms a guest is in: that stays on the
-- chat setup page and in the rooms themselves.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_guests`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game''s guests (people the moderators let into chat rooms without a seat, issue #68), with their posts in the game''s thread: the game page''s "Guests".'
BEGIN
  SELECT u.id, u.name, (SELECT COUNT(*) FROM Posts po WHERE po.game_id = p_game_id AND po.user_id = u.id) AS posts
    FROM Guests gu
    JOIN Users u ON u.id = gu.user_id
   WHERE gu.game_id = p_game_id
   ORDER BY u.name, u.id;
END
