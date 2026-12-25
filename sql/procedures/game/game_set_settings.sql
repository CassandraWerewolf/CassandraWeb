-- game_set_settings: a game's alias, missing-player warning and dawn chat
-- reset settings.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/settings (inventory: werewolf/alias.php,
--   activate_aliases.php, missing_warning.php, the remote call
--   change_dawn_reset)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_alias_display
--   ('None', 'Private', 'Public'); p_vote_by_alias, p_phys_by_alias (1 or 0);
--   p_missing_hr (hours, or NULL: off); p_dawn_chat_reset (1 or 0)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor
--
-- The old dawn reset was a toggle (a double click undid it); this sets what
-- it's given. A missing-player warning of 0 hours is off (NULL), as the game
-- page reads it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_settings`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_alias_display varchar(10), IN p_vote_by_alias tinyint,
    IN p_phys_by_alias tinyint, IN p_missing_hr int, IN p_dawn_chat_reset tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s alias, missing-player warning and dawn chat reset settings.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  UPDATE Games
     SET alias_display = p_alias_display, vote_by_alias = IF(p_vote_by_alias, 'Yes', 'No'),
         phys_by_alias = IF(p_phys_by_alias, 'Yes', 'No'), missing_hr = NULLIF(p_missing_hr, 0),
         dawn_chat_reset = IF(p_dawn_chat_reset, 'Yes', 'No')
   WHERE id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
