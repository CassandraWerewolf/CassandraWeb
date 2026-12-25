-- game_is_full: whether a game has as many players as its limit.
--
-- Access: none
-- Called by: game_stale_reason; later the sign-up procedures, which set
--   Games.full_since when a join fills the game (inventory:
--   werewolf/php/stale.php stale_full_sql, werewolf/php/bgg.php)
-- Parameters: p_game_id
-- Returns: 1 or 0 (0 when no limit is set, or the game doesn't exist)
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `game_is_full`(p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether a game has as many players as its limit.'
BEGIN
  RETURN COALESCE((SELECT (SELECT COUNT(*) FROM Seats s WHERE s.game_id = g.id) >= g.max_players
                     FROM Games g WHERE g.id = p_game_id), 0);
END
