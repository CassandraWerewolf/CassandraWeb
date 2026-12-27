-- auth_password_breach_set: record what a login's password check found
-- (step 7.3, "Ask at login"): the password is in a data breach or on the
-- common-password list (the site then asks the player to change it), or it
-- isn't (the notice goes away).
--
-- Access: player, staff, admin
-- Called by: server/src/auth/login.ts after a login with a password (the
--   login form and the old cassy_uid/cassy_pwd cookies), as the logged-in
--   user's level's account (new in the rebuild; the old site never checked)
-- Parameters: p_user_id (the user who just logged in); p_checked_hash: the
--   stored hash the password matches now; p_breached: 1 found, 0 not found
-- Returns: nothing
-- Errors: none. Nothing changes when the password changed meanwhile (the
--   hash differs): the check was about the old password.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_password_breach_set`(
  p_user_id int unsigned,
  p_checked_hash varchar(255),
  p_breached boolean
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Record what a login''s password check found (step 7.3, "Ask at login"): the password is in a data breach or on the common-password list (the site then asks the player to change it), or it isn''t (the notice goes away).'
BEGIN
  UPDATE Users
     SET password_breached_at = CASE WHEN p_breached THEN COALESCE(password_breached_at, NOW()) END
   WHERE id = p_user_id
     AND CAST(password AS BINARY) = CAST(p_checked_hash AS BINARY);
END
