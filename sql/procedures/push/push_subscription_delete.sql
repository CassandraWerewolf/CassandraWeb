-- push_subscription_delete: remove one of your devices, by its id (the
-- device list) or by its endpoint ("this device stops"; the endpoint comes
-- in the request body, so the address never reaches a log).
--
-- Access: player, staff, admin
-- Called by: DELETE /api/me/push/subscriptions/:id and
--   DELETE /api/me/push/subscriptions (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player); p_id (the device) or NULL;
--   p_endpoint (used when p_id is NULL) or NULL
-- Returns: one row: deleted (1 or 0)
-- Errors: not_allowed (by id: not one of your devices, the same answer as
--   none). By endpoint, one that isn't yours, or is gone already, deletes
--   nothing and answers deleted 0.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_subscription_delete`(
    IN p_user_id int unsigned, IN p_id int unsigned, IN p_endpoint varchar(1000))
  COMMENT 'Remove one of your devices, by its id (the device list) or by its endpoint ("this device stops"; the endpoint comes in the request body, so the address never reaches a log).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  IF p_id IS NOT NULL THEN
    DELETE FROM Push_subscriptions WHERE id = p_id AND user_id = p_user_id;
    IF ROW_COUNT() = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
    END IF;
    SELECT 1 AS deleted;
  ELSE
    DELETE FROM Push_subscriptions WHERE endpoint = p_endpoint AND user_id = p_user_id;
    SELECT ROW_COUNT() AS deleted;
  END IF;
END
