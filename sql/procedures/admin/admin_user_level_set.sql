-- admin_user_level_set: change a player's level (block, unblock, staff,
-- admin), and record the change.
--
-- Access: admin
-- Called by: PUT /api/admin/users/:id/level (server/src/api/routes/admin.ts)
--   (inventory: new in the rebuild; levels were changed by hand in SQL)
-- Parameters: p_admin_id: the logged-in admin; p_user_id: whose level;
--   p_level: 0 Blocked, 1 Admin, 2 Staff, 3 Player
-- Returns: one row: from_level, to_level, changed (0: it was that level
--   already, nothing recorded)
-- Errors: not_allowed (the caller isn't an admin); own_level (your own
--   account: an admin can't lock themselves out, and so the last admin can
--   never go); bad_level; account_not_found
--
-- The login check reads the level on every request, so a block takes
-- effect at once: in each browser, the player's next request is refused
-- with the blocked message and that login ends (the session hook, as the
-- old site did); an open live stream closes at its next check (within a
-- minute). After unblocking, they log in again. Blocking also deletes their
-- Web Push devices (Push_subscriptions, rebuild migration 42), so nothing is
-- sent to a blocked player; they subscribe again after unblocking.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_user_level_set`(
  IN p_admin_id int unsigned,
  IN p_user_id int unsigned,
  IN p_level int
)
  COMMENT 'Change a player''s level (block, unblock, staff, admin), and record the change.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change a player''s level (block, unblock, staff, admin), and record the change.'
BEGIN
  DECLARE v_from tinyint unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_from = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_level IS NULL OR p_level NOT BETWEEN 0 AND 3 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_level';
  END IF;

  START TRANSACTION;
  IF COALESCE(perm_active_level(p_admin_id), 0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_user_id = p_admin_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'own_level';
  END IF;
  SELECT u.level INTO v_from FROM Users u WHERE u.id = p_user_id FOR UPDATE;
  IF v_from IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'account_not_found';
  END IF;

  IF v_from <> p_level THEN
    UPDATE Users SET level = p_level WHERE id = p_user_id;
    INSERT INTO User_level_changes (user_id, changed_by, from_level, to_level)
      VALUES (p_user_id, p_admin_id, v_from, p_level);
  END IF;
  IF p_level = 0 THEN
    DELETE FROM Push_subscriptions WHERE user_id = p_user_id;
  END IF;
  COMMIT;

  SELECT v_from AS from_level, p_level AS to_level, IF(v_from <> p_level, 1, 0) AS changed;
END
