-- perm_active_level: a user's level when they count as logged in (1 Admin,
-- 2 Staff, 3 Player); NULL for no user, an unknown user or a blocked one
-- (level 0).
--
-- Access: none
-- Called by: the perm_* rules (inventory: werewolf/php/permissions.php, perm_logged_in)
-- Parameters: p_user_id: the logged-in user (NULL: logged out)
-- Returns: 1, 2, 3 or NULL
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_active_level`(p_user_id int unsigned)
  RETURNS tinyint unsigned
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A user''s level when they count as logged in (1 Admin, 2 Staff, 3 Player); NULL for no user, an unknown user or a blocked one (level 0).'
BEGIN
  DECLARE v_level tinyint unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_level = NULL;
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT u.level INTO v_level FROM Users u WHERE u.id = p_user_id;
  RETURN IF(v_level BETWEEN 1 AND 3, v_level, NULL);
END
