-- auth_user_by_id: a user and their stored password hash, by id.
--
-- Access: guest, player, staff, admin
-- Called by: server/src/auth/login.ts: the old cassy_uid/cassy_pwd cookies
--   (guest; the id comes from the browser and the password proves it) and
--   checking a logged-in user's own password (their level's account)
--   (inventory: werewolf/php/auth.php)
-- Parameters: p_user_id
-- Returns: id, name, level, password_hash; no row for an unknown id
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_user_by_id`(p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT u.id, u.name, u.level, u.password AS password_hash
    FROM Users u
   WHERE u.id = p_user_id;
END
