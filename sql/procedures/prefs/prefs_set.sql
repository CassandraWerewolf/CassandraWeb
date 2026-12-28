-- prefs_set: store your saved choices, replacing what was there (the browser
-- sends the whole document; the last save wins).
--
-- Access: player, staff, admin
-- Called by: PUT /api/me/prefs (server/src/api/routes/prefs.ts)
--   (inventory: new in the rebuild)
-- Parameters: p_user_id: the logged-in player; p_prefs: a JSON object,
--   already shape-checked in Node (cassy-shared/api prefs.ts)
-- Returns: one row: updated_at
-- Errors: bad_prefs (not a JSON object, or over 64 KB)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `prefs_set`(
  IN p_user_id int unsigned,
  IN p_prefs longtext
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Store your saved choices, replacing what was there (the browser sends the whole document; the last save wins).'
BEGIN
  IF p_prefs IS NULL OR NOT JSON_VALID(p_prefs) OR JSON_TYPE(p_prefs) <> 'OBJECT'
     OR OCTET_LENGTH(p_prefs) > 65536 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_prefs';
  END IF;
  INSERT INTO User_prefs (user_id, prefs) VALUES (p_user_id, p_prefs)
    ON DUPLICATE KEY UPDATE prefs = VALUES(prefs), updated_at = current_timestamp(3);
  SELECT p.updated_at FROM User_prefs p WHERE p.user_id = p_user_id;
END
