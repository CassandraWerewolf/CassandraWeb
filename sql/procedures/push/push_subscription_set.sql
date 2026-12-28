-- push_subscription_set: set one of your devices' kind switches; they also
-- become the switches your next new device starts with (Push_settings).
--
-- Access: player, staff, admin
-- Called by: PUT /api/me/push/subscriptions/:id (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player), p_id (the device), and the
--   switches p_messages, p_mentions_threads, p_dusk, p_dawn (1: on, 0: off)
-- Returns: the device's row (push_subscription_row)
-- Errors: not_allowed (not one of your devices: the same answer as none)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_subscription_set`(
    IN p_user_id int unsigned, IN p_id int unsigned,
    IN p_messages tinyint, IN p_mentions_threads tinyint, IN p_dusk tinyint, IN p_dawn tinyint)
  COMMENT 'Set one of your devices'' kind switches; they also become the switches your next new device starts with (Push_settings).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_owner int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_owner = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT s.user_id INTO v_owner FROM Push_subscriptions s WHERE s.id = p_id FOR UPDATE;
  IF perm_active_level(p_user_id) IS NULL OR NOT (v_owner <=> p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  UPDATE Push_subscriptions
     SET messages = IF(p_messages, 1, 0), mentions_threads = IF(p_mentions_threads, 1, 0),
         dusk = IF(p_dusk, 1, 0), dawn = IF(p_dawn, 1, 0)
   WHERE id = p_id;
  INSERT INTO Push_settings (user_id, messages, mentions_threads, dusk, dawn)
  VALUES (p_user_id, IF(p_messages, 1, 0), IF(p_mentions_threads, 1, 0), IF(p_dusk, 1, 0), IF(p_dawn, 1, 0))
  ON DUPLICATE KEY UPDATE messages = VALUES(messages), mentions_threads = VALUES(mentions_threads),
                          dusk = VALUES(dusk), dawn = VALUES(dawn), updated_at = NOW();
  COMMIT;
  CALL push_subscription_row(p_user_id, p_id);
END
