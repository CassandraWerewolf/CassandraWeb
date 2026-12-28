-- avatar_bgg_deleted_set: mark (or unmark) a user whose BGG account is gone.
--
-- Access: player, staff, admin, jobs
-- Called by: server/src/avatars/refresh.ts (avatarBggDeleted): POST
--   /api/me/avatar/refresh (your own) and the daily avatar job
--   (main's PR #188: werewolf/php/avatar.php avatar_refresh)
-- Parameters: p_user_id; p_deleted: 1 when BGG answered that the name has no
--   account, 0 when a lookup found it
-- Returns: nothing
-- Errors: none
--
-- Marking keeps the first time it was found (a later 404 changes nothing);
-- unmarking clears it, so a player who re-created their BGG account and
-- presses "Refresh from BGG" is back on the daily job's list. Changes only a
-- row that needs it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `avatar_bgg_deleted_set`(IN p_user_id int unsigned, IN p_deleted tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Mark (or unmark) a user whose BGG account is gone.'
BEGIN
  IF p_deleted THEN
    UPDATE Users SET bgg_deleted_at = NOW() WHERE id = p_user_id AND bgg_deleted_at IS NULL;
  ELSE
    UPDATE Users SET bgg_deleted_at = NULL WHERE id = p_user_id AND bgg_deleted_at IS NOT NULL;
  END IF;
END
