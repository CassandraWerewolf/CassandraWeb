-- auth_attempts_clear: forget the attempts of a kind for a name from an IP,
-- after the owner proved who they are.
--
-- Access: player, staff, admin
-- Called by: auth_login (a good login); server/src/auth/login.ts (a logged-in
--   user's own password checked) (inventory: werewolf/php/throttle.php)
-- Parameters: p_kind, p_name (as stored in Users), p_ip (text)
-- Returns: nothing
-- Errors: none
--
-- Helper and endpoint at once: it doesn't start or end a transaction, so
-- auth_login can call it inside its own.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_attempts_clear`(
  p_kind enum('signup','password_sent','login_fail'),
  p_name varchar(50),
  p_ip varchar(45)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Forget the attempts of a kind for a name from an IP, after the owner proved who they are.'
BEGIN
  DELETE FROM Auth_attempts
   WHERE kind = p_kind AND name = p_name AND ip = INET6_ATON(p_ip);
END
