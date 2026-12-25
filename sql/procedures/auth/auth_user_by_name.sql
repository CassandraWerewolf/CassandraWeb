-- auth_user_by_name: the user a login form names, with their stored password
-- hash, so Node can check the typed password (bcrypt runs in Node).
--
-- Access: guest
-- Called by: server/src/auth/login.ts (POST /api/login; inventory: werewolf/php/auth.php)
-- Parameters: p_name: as typed; the column's collation ignores case and accents
-- Returns: id, name (as stored), level, avatar, password_breached (step 7.3), password_hash; no row for an
--   unknown name
--   avatar: the BGG avatar file Bio names (step 4.5e), or NULL
-- Errors: none
--
-- Logging in establishes who is asking, before any level is known, so it
-- runs as guest.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_user_by_name`(p_name varchar(50))
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The user a login form names, with their stored password hash, so Node can check the typed password (bcrypt runs in Node).'
BEGIN
  SELECT u.id, u.name, u.level, b.avatar, u.password_breached_at IS NOT NULL AS password_breached,
         u.password AS password_hash
    FROM Users u
    LEFT JOIN Bio b ON b.user_id = u.id
   WHERE u.name = p_name;
END
