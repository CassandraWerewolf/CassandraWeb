-- push_failed: record a failed send to a device, and delete the device when
-- it is gone or keeps failing.
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), after each send that
--   failed (not after a 429: the sender backs off instead)
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: p_id (the subscription); p_gone (1: the push service answered
--   404 or 410, the browser dropped the subscription)
-- Returns: one row: deleted (1: the subscription was deleted)
-- Errors: none
--
-- Deleted: when gone, after 5 failures in a row, or when it fails and has
-- had no success for 60 days (counted from when it was added if never).
-- A device that is never sent anything is never deleted for that.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_failed`(IN p_id int unsigned, IN p_gone tinyint)
  COMMENT 'Record a failed send to a device, and delete the device when it is gone or keeps failing.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  IF p_gone THEN
    DELETE FROM Push_subscriptions WHERE id = p_id;
  ELSE
    UPDATE Push_subscriptions SET failures = LEAST(failures + 1, 255) WHERE id = p_id;
    DELETE FROM Push_subscriptions
     WHERE id = p_id AND (failures >= 5 OR COALESCE(last_ok_at, created_at) < NOW() - INTERVAL 60 DAY);
  END IF;
  SELECT ROW_COUNT() AS deleted;
END
