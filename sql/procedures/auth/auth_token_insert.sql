-- auth_token_insert: store a new login token, and clear out tokens that
-- expired more than a day ago.
--
-- Access: none
-- Called by: auth_login, auth_password_change (inventory: werewolf/php/auth.php)
-- Parameters: p_user_id; p_persistent: "Permanent Login"; p_selector (8 bytes)
--   and p_validator_hash (SHA-256 of the validator, 32 bytes)
-- Returns: nothing
-- Errors: none
--
-- How long a token lives is decided here: a year with "Permanent Login",
-- otherwise 30 days (the cookie itself ends with the browser session).

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_token_insert`(
  p_user_id int unsigned,
  p_persistent boolean,
  p_selector binary(8),
  p_validator_hash binary(32)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Store a new login token, and clear out tokens that expired more than a day ago.'
BEGIN
  INSERT INTO Remember_tokens (user_id, selector, validator_hash, persistent, expires, created)
  VALUES (p_user_id, p_selector, p_validator_hash, IF(p_persistent, 1, 0),
          NOW() + INTERVAL IF(p_persistent, 365, 30) DAY, NOW());
  DELETE FROM Remember_tokens WHERE expires < NOW() - INTERVAL 1 DAY;
END
