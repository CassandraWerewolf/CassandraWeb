-- auth_attempt_record: count one attempt of a kind, for a name and/or from an
-- IP, and forget attempts older than a day.
--
-- Access: guest, player, staff, admin
-- Called by: server/src/auth/limits.ts (failed logins; later the sign-up page)
--   (inventory: werewolf/php/throttle.php)
-- Parameters: p_kind; p_name (NULL: not counted by name); p_ip (text, NULL:
--   not counted by IP)
-- Returns: nothing
-- Errors: none
--
-- A failed login counts against the name only when the user exists, with
-- the name as stored, so the table never holds whatever was typed.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_attempt_record`(
  p_kind enum('signup','password_sent','login_fail'),
  p_name varchar(50),
  p_ip varchar(45)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Count one attempt of a kind, for a name and/or from an IP, and forget attempts older than a day.'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  DELETE FROM Auth_attempts WHERE created < NOW() - INTERVAL 1 DAY;
  INSERT INTO Auth_attempts (kind, name, ip, created) VALUES (p_kind, p_name, INET6_ATON(p_ip), NOW());
  COMMIT;
END
