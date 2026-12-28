-- push_subscription_rename: give one of your devices your own name ("Work
-- phone"). Unlike the switches, a name doesn't carry over to your next device.
--
-- Access: player, staff, admin
-- Called by: PUT /api/me/push/subscriptions/:id/label (server/src/api/routes/push.ts)
--   (inventory: new in the rebuild; plan "Web Push notifications", step 7.5 part C)
-- Parameters: p_user_id (the logged-in player), p_id (the device), p_label
--   (the name; Node trims it and checks it first, and it is checked again here)
-- Returns: the device's row (push_subscription_row)
-- Errors: not_allowed (not one of your devices: the same answer as none),
--   bad_label (empty after trimming, over 100 characters, or holding < or >:
--   a name is plain text, never HTML)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_subscription_rename`(
    IN p_user_id int unsigned, IN p_id int unsigned, IN p_label varchar(200))
  COMMENT 'Give one of your devices your own name ("Work phone"). Unlike the switches, a name doesn''t carry over to your next device.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_owner int unsigned DEFAULT NULL;
  DECLARE v_label varchar(200) DEFAULT TRIM(p_label);
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_owner = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF v_label IS NULL OR v_label = '' OR CHAR_LENGTH(v_label) > 100 OR v_label LIKE '%<%' OR v_label LIKE '%>%' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_label';
  END IF;
  START TRANSACTION;
  SELECT s.user_id INTO v_owner FROM Push_subscriptions s WHERE s.id = p_id FOR UPDATE;
  IF perm_active_level(p_user_id) IS NULL OR NOT (v_owner <=> p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  UPDATE Push_subscriptions SET label = v_label WHERE id = p_id;
  COMMIT;
  CALL push_subscription_row(p_user_id, p_id);
END
