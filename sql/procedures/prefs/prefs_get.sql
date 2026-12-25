-- prefs_get: your saved choices (layouts, filters, panels), or no row when
-- you have none yet.
--
-- Access: player, staff, admin
-- Called by: GET /api/me/prefs (server/src/api/routes/prefs.ts)
--   (inventory: new in the rebuild; the mockup kept these in the browser)
-- Parameters: p_user_id: the logged-in player
-- Returns: zero or one row: prefs (JSON text), updated_at
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `prefs_get`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Your saved choices (layouts, filters, panels), or no row when you have none yet.'
BEGIN
  SELECT p.prefs, p.updated_at FROM User_prefs p WHERE p.user_id = p_user_id;
END
