-- admin_level_changes: the latest changes to players' levels, newest first.
--
-- Access: admin
-- Called by: GET /api/admin/level-changes (server/src/api/routes/admin.ts)
--   (inventory: new in the rebuild)
-- Parameters: p_user_id: one account's changes (NULL: everyone's);
--   p_limit: at most this many (1-500)
-- Returns: one row per change: id, user_id, user_name, changed_by,
--   changed_by_name, from_level, to_level, changed_at
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_level_changes`(
  IN p_user_id int unsigned,
  IN p_limit int
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The latest changes to players'' levels, newest first.'
BEGIN
  DECLARE v_limit int DEFAULT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
  SELECT c.id, c.user_id, u.name AS user_name, c.changed_by, b.name AS changed_by_name,
         c.from_level, c.to_level, c.changed_at
    FROM User_level_changes c
    JOIN Users u ON u.id = c.user_id
    JOIN Users b ON b.id = c.changed_by
   WHERE p_user_id IS NULL OR c.user_id = p_user_id
   ORDER BY c.id DESC
   LIMIT v_limit;
END
