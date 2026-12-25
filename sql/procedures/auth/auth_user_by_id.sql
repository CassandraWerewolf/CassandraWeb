-- auth_user_by_id: a user and their stored password hash, by id.
--
-- Access: guest, player, staff, admin
-- Called by: server/src/auth/login.ts: the old cassy_uid/cassy_pwd cookies
--   (guest; the id comes from the browser and the password proves it) and
--   checking a logged-in user's own password (their level's account)
--   (inventory: werewolf/php/auth.php)
-- Parameters: p_user_id
-- Returns: id, name, level, avatar, password_breached (step 7.3), password_hash; no row for an unknown id
--   avatar: the BGG avatar file Bio names (step 4.5e), or NULL
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_user_by_id`(p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A user and their stored password hash, by id.'
BEGIN
  SELECT u.id, u.name, u.level, b.avatar, u.password_breached_at IS NOT NULL AS password_breached,
         u.password AS password_hash
    FROM Users u
    LEFT JOIN Bio b ON b.user_id = u.id
   WHERE u.id = p_user_id;
END
