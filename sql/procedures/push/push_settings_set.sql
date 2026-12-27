-- push_settings_set: set the kind switches your next new device starts
-- with; the devices you have keep their own (push_subscription_set).
--
-- Access: player, staff, admin
-- Called by: PUT /api/me/push/settings (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player), p_messages,
--   p_mentions_threads, p_dusk, p_dawn (1: on, 0: off)
-- Returns: push_settings_get's row
-- Errors: not_allowed (not logged in, or blocked)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_settings_set`(
    IN p_user_id int unsigned, IN p_messages tinyint, IN p_mentions_threads tinyint, IN p_dusk tinyint, IN p_dawn tinyint)
  COMMENT 'Set the kind switches your next new device starts with; the devices you have keep their own (push_subscription_set).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  INSERT INTO Push_settings (user_id, messages, mentions_threads, dusk, dawn)
  VALUES (p_user_id, IF(p_messages, 1, 0), IF(p_mentions_threads, 1, 0), IF(p_dusk, 1, 0), IF(p_dawn, 1, 0))
  ON DUPLICATE KEY UPDATE messages = VALUES(messages), mentions_threads = VALUES(mentions_threads),
                          dusk = VALUES(dusk), dawn = VALUES(dawn), updated_at = NOW();
  CALL push_settings_get(p_user_id);
END
