-- perm_active_level: a user's level when they count as logged in (1 Admin,
-- 2 Staff, 3 Player); NULL for no user, an unknown user or a blocked one
-- (level 0).
--
-- Access: none
-- Called by: admin_user_level_set, am_admin_games, am_admin_notice,
--   am_admin_resume, am_game_create, am_template_copy, am_template_create,
--   am_template_get, am_template_import, am_template_lock, am_template_set_mode,
--   am_templates_list, am_templates_startable, game_cancel, game_close,
--   game_create, game_edit_view, game_lock_for_edit, game_seat_add,
--   order_status, perm_can_close_game, perm_can_edit_game, perm_can_note,
--   perm_can_read_chat_room, perm_can_use_game_chat, perm_is_current_player,
--   perm_is_participant, push_mute_set, push_reminder_targets,
--   push_settings_set, push_subscription_add, push_subscription_rename,
--   push_subscription_set, push_test_ask, seat_handover, seat_replacement_set,
--   signup_lock_game and signup_post_thread (inventory: werewolf/php/permissions.php,
--   perm_logged_in)
-- Parameters: p_user_id: the logged-in user (NULL: logged out)
-- Returns: 1, 2, 3 or NULL
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_active_level`(p_user_id int unsigned)
  RETURNS tinyint unsigned
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A user''s level when they count as logged in (1 Admin, 2 Staff, 3 Player); NULL for no user, an unknown user or a blocked one (level 0).'
BEGIN
  DECLARE v_level tinyint unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_level = NULL;
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT u.level INTO v_level FROM Users u WHERE u.id = p_user_id;
  RETURN IF(v_level BETWEEN 1 AND 3, v_level, NULL);
END
