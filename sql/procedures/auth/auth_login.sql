-- auth_login: finish a login whose password Node has checked: replace an
-- old-format hash, store the new token and forget the user's failed logins
-- from this IP. All or nothing.
--
-- Access: guest
-- Called by: server/src/auth/login.ts (POST /api/login, and the old
--   cassy_uid/cassy_pwd cookies) (inventory: werewolf/php/auth.php)
-- Parameters: p_user_id; p_checked_hash: the stored hash the password was
--   checked against; p_new_hash: its replacement, or NULL to keep it;
--   p_persistent: "Permanent Login"; p_selector, p_validator_hash: the new
--   token (8 and 32 bytes); p_ip: the visitor's IP (text)
-- Returns: id, name, level, avatar (the BGG avatar file Bio names, step
--   4.5e, or NULL), password_breached (as auth_token_user)
-- Errors: user_not_found; password_changed (the hash changed since it was
--   checked); blocked (level 0); bad_hash (p_new_hash isn't an Argon2id hash)
--
-- The database's second line: a token is only ever issued for the user whose
-- hash Node just checked, never for a blocked user, and a replacement hash
-- must be Argon2id ($argon2id$, step 7.3), so a bug can't store a password
-- in plain text.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_login`(
  p_user_id int unsigned,
  p_checked_hash varchar(255),
  p_new_hash varchar(255),
  p_persistent boolean,
  p_selector binary(8),
  p_validator_hash binary(32),
  p_ip varchar(45)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Finish a login whose password Node has checked: replace an old-format hash, store the new token and forget the user''s failed logins from this IP. All or nothing.'
BEGIN
  DECLARE v_name varchar(50);
  DECLARE v_password varchar(255);
  DECLARE v_level tinyint unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_name = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_new_hash IS NOT NULL
     AND CAST(p_new_hash AS BINARY) NOT REGEXP '^\\$argon2id\\$v=19\\$m=[0-9]{5,7},t=[0-9]{1,2},p=[0-9]{1,2}\\$[A-Za-z0-9+/]{22}\\$[A-Za-z0-9+/]{43}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_hash';
  END IF;

  START TRANSACTION;
  SELECT u.name, u.password, u.level
    INTO v_name, v_password, v_level
    FROM Users u
   WHERE u.id = p_user_id
     FOR UPDATE;
  IF v_name IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'user_not_found';
  END IF;
  -- Hashes compare byte for byte: the column's collation ignores case.
  IF p_checked_hash IS NULL OR CAST(v_password AS BINARY) <> CAST(p_checked_hash AS BINARY) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'password_changed';
  END IF;
  IF v_level = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'blocked';
  END IF;

  IF p_new_hash IS NOT NULL THEN
    UPDATE Users SET password = p_new_hash WHERE id = p_user_id;
  END IF;
  CALL auth_token_insert(p_user_id, p_persistent, p_selector, p_validator_hash);
  CALL auth_attempts_clear('login_fail', v_name, p_ip);
  COMMIT;

  SELECT p_user_id AS id, v_name AS name, v_level AS level,
         (SELECT b.avatar FROM Bio b WHERE b.user_id = p_user_id) AS avatar,
         (SELECT u.password_breached_at IS NOT NULL FROM Users u WHERE u.id = p_user_id) AS password_breached;
END
