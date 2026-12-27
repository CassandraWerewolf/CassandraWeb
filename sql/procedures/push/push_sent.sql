-- push_sent: record that a push service took a notification for a device.
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), after each send that succeeded
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: p_id (the subscription)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_sent`(IN p_id int unsigned)
  COMMENT 'Record that a push service took a notification for a device.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  UPDATE Push_subscriptions SET last_ok_at = NOW(), failures = 0 WHERE id = p_id;
END
