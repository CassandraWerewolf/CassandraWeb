-- push_subscriptions_list: your devices that get notifications.
--
-- Access: player, staff, admin
-- Called by: GET /api/me/push/subscriptions (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player)
-- Returns: push_subscription_row's rows, newest first (never an endpoint)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_subscriptions_list`(IN p_user_id int unsigned)
  COMMENT 'Your devices that get notifications.'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  CALL push_subscription_row(COALESCE(p_user_id, 0), NULL);
END
