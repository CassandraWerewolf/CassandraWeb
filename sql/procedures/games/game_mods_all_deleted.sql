-- game_mods_all_deleted: whether every moderator of a game has a deleted BGG
-- account (Users.bgg_deleted_at); 0 for a game with no moderators.
--
-- Access: none
-- Called by: deleted_accounts_list, game_cancel_deleted_mods and
--   games_orphan_notice (the daily deleted-accounts job)
-- Parameters: p_game_id
-- Returns: 1 or 0
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `game_mods_all_deleted`(p_game_id int unsigned)
  RETURNS tinyint(1)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether every moderator of a game has a deleted BGG account (Users.bgg_deleted_at); 0 for a game with no moderators.'
BEGIN
  RETURN EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p_game_id)
     AND NOT EXISTS (SELECT 1 FROM Moderators m JOIN Users u ON u.id = m.user_id
                      WHERE m.game_id = p_game_id AND u.bgg_deleted_at IS NULL);
END
