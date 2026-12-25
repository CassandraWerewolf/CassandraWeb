-- auth_token_delete: log one browser out: delete its token.
--
-- Access: guest
-- Called by: server/src/auth/login.ts (POST /api/logout) (inventory: werewolf/php/auth.php)
-- Parameters: p_selector (8 bytes), p_validator_hash (32 bytes)
-- Returns: nothing
-- Errors: none
--
-- Needs the whole cookie, not just the selector, so knowing a selector
-- isn't enough to log someone out. Expired tokens are deleted too.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_token_delete`(
  p_selector binary(8),
  p_validator_hash binary(32)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Log one browser out: delete its token.'
BEGIN
  DELETE FROM Remember_tokens
   WHERE selector = p_selector AND validator_hash = p_validator_hash;
END
