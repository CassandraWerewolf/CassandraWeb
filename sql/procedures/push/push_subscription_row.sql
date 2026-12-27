-- push_subscription_row: one device as its owner sees it in the device list.
--
-- Access: none
-- Called by: push_subscription_add, push_subscription_rename,
--   push_subscription_set and push_subscriptions_list
-- Parameters: p_user_id (the owner), p_id (one device; NULL: all of p_user_id's)
-- Returns: id, app, label, messages, mentions_threads, dusk, dawn (1 or 0),
--   created_at, last_ok_at (database time, text); newest first. Never the
--   endpoint or the keys.
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_subscription_row`(
    IN p_user_id int unsigned, IN p_id int unsigned)
  COMMENT 'One device as its owner sees it in the device list.'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT s.id, s.app, s.label, s.messages, s.mentions_threads, s.dusk, s.dawn,
         DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
         DATE_FORMAT(s.last_ok_at, '%Y-%m-%d %H:%i:%s') AS last_ok_at
    FROM Push_subscriptions s
   WHERE s.user_id = p_user_id AND (p_id IS NULL OR s.id = p_id)
   ORDER BY s.created_at DESC, s.id DESC;
END
