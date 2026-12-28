-- push_tests_due: take the test notifications players asked for
-- (push_test_ask), each once.
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), every 15 seconds
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: none
-- Returns: one row per device: id, user_id, endpoint, p256dh, auth, app
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_tests_due`()
  COMMENT 'Take the test notifications players asked for (push_test_ask), each once.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS push_tests;
    RESIGNAL;
  END;

  DROP TEMPORARY TABLE IF EXISTS push_tests;
  CREATE TEMPORARY TABLE push_tests (id int unsigned NOT NULL PRIMARY KEY) ENGINE=MEMORY;
  START TRANSACTION;
  INSERT INTO push_tests (id) SELECT s.id FROM Push_subscriptions s WHERE s.test_wanted = 1 FOR UPDATE;
  UPDATE Push_subscriptions s JOIN push_tests t ON t.id = s.id SET s.test_wanted = 0;
  COMMIT;
  SELECT s.id, s.user_id, s.endpoint, s.p256dh, s.auth, s.app
    FROM push_tests t JOIN Push_subscriptions s ON s.id = t.id
   ORDER BY s.id;
  DROP TEMPORARY TABLE push_tests;
END
