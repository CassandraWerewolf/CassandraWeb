-- push_subscription_add: add this browser's Web Push subscription to your
-- devices, or move it to you (another player logged in on the same browser
-- takes it over).
--
-- Access: player, staff, admin
-- Called by: POST /api/me/push/subscriptions (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player); p_endpoint, p_p256dh,
--   p_auth: the browser's subscription, already checked in Node
--   (src/push/subscription.ts: https on a known push service, at most 1,000
--   characters, keys of the exact sizes: 87 and 22 base64url characters);
--   p_app: 'desktop' or 'mobile'; p_label: the browser's own name for the
--   device list, or NULL
-- Returns: the device's row (push_subscription_row)
-- Errors: not_allowed (not logged in, or blocked); push_bad_subscription
--   (the address or keys don't fit); push_device_limit (10 devices already);
--   push_try_again (another login added the same browser at the same moment:
--   answered as a refusal, so the database's message, which would hold the
--   endpoint, never reaches a log)
--
-- The same browser again (the app subscribes again on every start) keeps its
-- switches; a new device, or one taken over from someone else, starts with
-- your last choices (Push_settings). The endpoint is never returned.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_subscription_add`(
    IN p_user_id int unsigned, IN p_endpoint varchar(1000), IN p_p256dh varchar(100),
    IN p_auth varchar(40), IN p_app varchar(10), IN p_label varchar(100))
  COMMENT 'Add this browser''s Web Push subscription to your devices, or move it to you (another player logged in on the same browser takes it over).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_id int unsigned DEFAULT NULL;
  DECLARE v_owner int unsigned DEFAULT NULL;
  DECLARE v_count int;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  DECLARE EXIT HANDLER FOR 1062
  BEGIN
    ROLLBACK;
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'push_try_again';
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_endpoint IS NULL OR CHAR_LENGTH(p_endpoint) > 1000 OR p_endpoint NOT LIKE 'https://%'
     OR p_p256dh IS NULL OR p_p256dh NOT REGEXP '^[A-Za-z0-9_-]{87}$'
     OR p_auth IS NULL OR p_auth NOT REGEXP '^[A-Za-z0-9_-]{22}$'
     OR p_app IS NULL OR p_app NOT IN ('desktop', 'mobile') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'push_bad_subscription';
  END IF;

  START TRANSACTION;
  -- One change to a person's devices at a time (the 10-device count).
  SELECT COUNT(*) INTO v_count FROM Users u WHERE u.id = p_user_id FOR UPDATE;
  SELECT s.id, s.user_id INTO v_id, v_owner FROM Push_subscriptions s WHERE s.endpoint = p_endpoint FOR UPDATE;

  IF v_id IS NOT NULL AND v_owner = p_user_id THEN
    UPDATE Push_subscriptions
       SET p256dh = p_p256dh, auth = p_auth, app = p_app, label = COALESCE(p_label, label), failures = 0
     WHERE id = v_id;
  ELSE
    SELECT COUNT(*) INTO v_count FROM Push_subscriptions s WHERE s.user_id = p_user_id;
    IF v_count >= 10 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'push_device_limit';
    END IF;
    IF v_id IS NOT NULL THEN
      UPDATE Push_subscriptions s
        LEFT JOIN Push_settings ps ON ps.user_id = p_user_id
         SET s.user_id = p_user_id, s.p256dh = p_p256dh, s.auth = p_auth, s.app = p_app, s.label = p_label,
             s.messages = COALESCE(ps.messages, 1), s.mentions_threads = COALESCE(ps.mentions_threads, 1),
             s.dusk = COALESCE(ps.dusk, 1), s.dawn = COALESCE(ps.dawn, 1),
             s.created_at = NOW(), s.last_ok_at = NULL, s.failures = 0, s.test_wanted = 0, s.test_asked_at = NULL
       WHERE s.id = v_id;
    ELSE
      INSERT INTO Push_subscriptions (user_id, endpoint, p256dh, auth, app, label, messages, mentions_threads, dusk, dawn)
      SELECT p_user_id, p_endpoint, p_p256dh, p_auth, p_app, p_label,
             COALESCE(ps.messages, 1), COALESCE(ps.mentions_threads, 1), COALESCE(ps.dusk, 1), COALESCE(ps.dawn, 1)
        FROM (SELECT 1 AS one) x LEFT JOIN Push_settings ps ON ps.user_id = p_user_id;
      SET v_id = LAST_INSERT_ID();
    END IF;
  END IF;
  COMMIT;
  CALL push_subscription_row(p_user_id, v_id);
END
