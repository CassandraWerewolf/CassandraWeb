-- auth_password_change: change your own password, whose current password
-- Node has checked, and log out every other browser and device. This one
-- gets a new token, kept the way it was ("Permanent Login" or not). All or
-- nothing.
--
-- Access: player, staff, admin
-- Called by: server/src/auth/login.ts changeOwnPassword (PUT /api/me/password)
--   (inventory: werewolf/password.php; werewolf/php/auth.php auth_password_changed)
-- Parameters: p_user_id (the logged-in user); p_checked_hash: the stored hash
--   the current password was checked against; p_new_hash: the new password's
--   Argon2id hash; p_selector, p_validator_hash: this browser's current token
--   (NULL: none); p_new_selector, p_new_validator_hash: the new token
-- Returns: one row, persistent (0 or 1)
-- Errors: user_not_found; password_changed (the hash changed since it was
--   checked); blocked (level 0); bad_hash (p_new_hash isn't an Argon2id hash)
-- A new password clears Users.password_breached_at (step 7.3).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_password_change`(
  p_user_id int unsigned,
  p_checked_hash varchar(255),
  p_new_hash varchar(255),
  p_selector binary(8),
  p_validator_hash binary(32),
  p_new_selector binary(8),
  p_new_validator_hash binary(32)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change your own password, whose current password Node has checked, and log out every other browser and device. This one gets a new token, kept the way it was ("Permanent Login" or not). All or nothing.'
BEGIN
  DECLARE v_password varchar(255);
  DECLARE v_level tinyint unsigned;
  DECLARE v_persistent tinyint unsigned DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_level = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_new_hash IS NULL
     OR CAST(p_new_hash AS BINARY) NOT REGEXP '^\\$argon2id\\$v=19\\$m=[0-9]{5,7},t=[0-9]{1,2},p=[0-9]{1,2}\\$[A-Za-z0-9+/]{22}\\$[A-Za-z0-9+/]{43}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_hash';
  END IF;

  START TRANSACTION;
  SELECT u.password, u.level INTO v_password, v_level FROM Users u WHERE u.id = p_user_id FOR UPDATE;
  IF v_level IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'user_not_found';
  END IF;
  -- Hashes compare byte for byte: the column's collation ignores case.
  IF p_checked_hash IS NULL OR CAST(v_password AS BINARY) <> CAST(p_checked_hash AS BINARY) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'password_changed';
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

  UPDATE Users SET password = p_new_hash, password_breached_at = NULL WHERE id = p_user_id;
  DELETE FROM Remember_tokens WHERE user_id = p_user_id;
  CALL auth_token_insert(p_user_id, v_persistent, p_new_selector, p_new_validator_hash);
  COMMIT;

  SELECT v_persistent AS persistent;
END
