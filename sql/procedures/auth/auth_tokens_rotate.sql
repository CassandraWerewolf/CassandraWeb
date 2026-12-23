-- auth_tokens_rotate: after a password change, log the user out everywhere
-- and give this browser a new token, kept the way it was ("Permanent Login"
-- or not).
--
-- Access: player, staff, admin
-- Called by: server/src/auth/login.ts (password changes, from phase 5)
--   (inventory: werewolf/php/auth.php, auth_password_changed)
-- Parameters: p_user_id (the logged-in user); p_selector, p_validator_hash:
--   this browser's current token (NULL: none); p_new_selector,
--   p_new_validator_hash: the new token
-- Returns: one row, persistent (0 or 1)
-- Errors: user_not_found; blocked (level 0)

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_tokens_rotate`(
  p_user_id int unsigned,
  p_selector binary(8),
  p_validator_hash binary(32),
  p_new_selector binary(8),
  p_new_validator_hash binary(32)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_level tinyint unsigned;
  DECLARE v_persistent tinyint unsigned DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_level = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT u.level INTO v_level FROM Users u WHERE u.id = p_user_id FOR UPDATE;
  IF v_level IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'user_not_found';
  END IF;
  IF v_level = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'blocked';
  END IF;

  SELECT COALESCE(MAX(t.persistent), 0)
    INTO v_persistent
    FROM Remember_tokens t
   WHERE t.user_id = p_user_id
     AND t.selector = p_selector
     AND t.validator_hash = p_validator_hash
     AND t.expires > NOW();

  DELETE FROM Remember_tokens WHERE user_id = p_user_id;
  CALL auth_token_insert(p_user_id, v_persistent, p_new_selector, p_new_validator_hash);
  COMMIT;

  SELECT v_persistent AS persistent;
END
