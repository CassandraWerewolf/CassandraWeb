-- admin_users_list: accounts by level (the admins' lookup lists).
--
-- Access: admin
-- Called by: GET /api/admin/users?level= (server/src/api/routes/admin.ts)
--   (inventory: werewolf/admin/user_ids.php, werewolf/admin/privileged_users.php)
-- Parameters: p_filter: 'all' (every account, by name, as user_ids.php);
--   'privileged' (Admin and Staff, by level then name); 'admin', 'staff',
--   'blocked' (that level only, by name)
-- Returns: one row per account: id, name, level (0 Blocked, 1 Admin,
--   2 Staff, 3 Player)
-- Errors: bad_filter
--
-- privileged_users.php listed levels 0-2, so its "privileged" list was
-- mostly blocked accounts (14 of 20); blocked has its own filter now.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_users_list`(
  IN p_filter varchar(20)
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Accounts by level (the admins'' lookup lists).'
BEGIN
  IF p_filter IS NULL OR p_filter NOT IN ('all', 'privileged', 'admin', 'staff', 'blocked') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_filter';
  END IF;
  IF p_filter = 'all' THEN
    SELECT u.id, u.name, u.level FROM Users u ORDER BY u.name, u.id;
  ELSEIF p_filter = 'privileged' THEN
    SELECT u.id, u.name, u.level FROM Users u WHERE u.level IN (1, 2) ORDER BY u.level, u.name, u.id;
  ELSE
    SELECT u.id, u.name, u.level
      FROM Users u
     WHERE u.level = CASE p_filter WHEN 'admin' THEN 1 WHEN 'staff' THEN 2 ELSE 0 END
     ORDER BY u.name, u.id;
  END IF;
END
