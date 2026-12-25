-- moderator_comment_set: write (or clear) your own comment on a game you
-- moderated (shown on your games-moderated list).
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/moderator-comment (server/src/api/routes/players.ts)
--   (inventory: rpc:update_comment, moderator version)
-- Parameters: p_user_id: the logged-in user; p_game_id; p_comment: cleaned
--   HTML, or NULL to clear
-- Returns: nothing
-- Errors: game_not_found; not_moderator (you don't moderate this game)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `moderator_comment_set`(
  IN p_user_id int unsigned,
  IN p_game_id int unsigned,
  IN p_comment mediumtext
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Write (or clear) your own comment on a game you moderated (shown on your games-moderated list).'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p_game_id AND m.user_id = p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_moderator';
  END IF;
  UPDATE Moderators SET comment = p_comment WHERE game_id = p_game_id AND user_id = p_user_id;
END
