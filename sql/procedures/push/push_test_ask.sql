-- push_test_ask: ask for a test notification ("Notifications are on for
-- this device.") on one of your devices, or on all of them; the jobs
-- service sends it within 15 seconds (push_tests_due), since only it holds
-- the signing key.
--
-- Access: player, staff, admin
-- Called by: POST /api/me/push/test (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player), p_id (the device; NULL: all yours)
-- Returns: one row: devices (how many will get it)
-- Errors: not_allowed (not logged in, or not one of your devices);
--   push_no_device (you have none); push_test_wait (you asked less than a
--   minute ago)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_test_ask`(
    IN p_user_id int unsigned, IN p_id int unsigned)
  COMMENT 'Ask for a test notification ("Notifications are on for this device.") on one of your devices, or on all of them; the jobs service sends it within 15 seconds (push_tests_due), since only it holds the signing key.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_count int;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  START TRANSACTION;
  SELECT COUNT(*) INTO v_count FROM Users u WHERE u.id = p_user_id FOR UPDATE;
  IF p_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Push_subscriptions s WHERE s.id = p_id AND s.user_id = p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Push_subscriptions s WHERE s.user_id = p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'push_no_device';
  END IF;
  IF EXISTS (SELECT 1 FROM Push_subscriptions s
              WHERE s.user_id = p_user_id AND s.test_asked_at > NOW() - INTERVAL 1 MINUTE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'push_test_wait';
  END IF;
  UPDATE Push_subscriptions
     SET test_wanted = 1, test_asked_at = NOW()
   WHERE user_id = p_user_id AND (p_id IS NULL OR id = p_id);
  SET v_count = ROW_COUNT();
  COMMIT;
  SELECT v_count AS devices;
END
