-- push_mute_set: mute or unmute a game, so nothing from it (or its
-- sub-threads) reaches any of your devices.
--
-- Access: player, staff, admin
-- Called by: PUT and DELETE /api/me/push/mutes/:game (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player), p_game_id, p_muted (1: mute, 0: unmute)
-- Returns: push_settings_get's row
-- Errors: not_allowed (not logged in, or blocked); game_not_found
--
-- Any game may be muted: games are public, and a mute only ever silences
-- what would have reached you.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_mute_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_muted tinyint)
  COMMENT 'Mute or unmute a game, so nothing from it (or its sub-threads) reaches any of your devices.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF p_muted THEN
    INSERT IGNORE INTO Push_game_mutes (user_id, game_id) VALUES (p_user_id, p_game_id);
  ELSE
    DELETE FROM Push_game_mutes WHERE user_id = p_user_id AND game_id = p_game_id;
  END IF;
  CALL push_settings_get(p_user_id);
END
