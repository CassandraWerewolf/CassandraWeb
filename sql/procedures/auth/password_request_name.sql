-- password_request_name: the account a password request names, if there is one.
--
-- Access: guest, player, staff, admin
-- Called by: POST /api/password-request (server/src/auth/passwordRequest.ts)
--   (inventory: werewolf/signup.php, its name lookup)
-- Parameters: p_name: the name as typed, trimmed
-- Returns: one row (id, name: the name as stored) when an account has that
--   name (compared ignoring case and accents, as the unique key); else none
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `password_request_name`(IN p_name varchar(50))
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The account a password request names, if there is one.'
BEGIN
  SELECT id, name FROM Users WHERE name = p_name ORDER BY id LIMIT 1;
END
