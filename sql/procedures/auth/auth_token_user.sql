-- auth_token_user: who a login cookie belongs to, on every request.
--
-- Access: guest
-- Called by: server/src/auth/login.ts (the auth hook) (inventory: werewolf/php/auth.php)
-- Parameters: p_selector (8 bytes), p_validator_hash (SHA-256 of the cookie's
--   validator, 32 bytes)
-- Returns: id, name, level, avatar (the BGG avatar file Bio names, step
--   4.5e, or NULL), password_breached (1: the last login found the password
--   breached or common, step 7.3); no row when the token is unknown, expired,
--   revoked or the validator doesn't match
-- Errors: none
--
-- The validator hash is compared here, so stored hashes never leave the
-- database. Resolving who is asking comes before any level is known, so it
-- runs as guest.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_token_user`(
  p_selector binary(8),
  p_validator_hash binary(32)
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who a login cookie belongs to, on every request.'
BEGIN
  SELECT u.id, u.name, u.level, b.avatar, u.password_breached_at IS NOT NULL AS password_breached
    FROM Remember_tokens t
    JOIN Users u ON u.id = t.user_id
    LEFT JOIN Bio b ON b.user_id = u.id
   WHERE t.selector = p_selector
     AND t.validator_hash = p_validator_hash
     AND t.expires > NOW();
END
