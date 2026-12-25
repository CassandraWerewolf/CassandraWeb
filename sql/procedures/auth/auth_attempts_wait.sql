-- auth_attempts_wait: how long before another attempt of one kind is allowed,
-- for a name and/or from an IP, counted in Auth_attempts.
--
-- Access: guest, player, staff, admin
-- Called by: server/src/auth/limits.ts (logins; later the sign-up page)
--   (inventory: werewolf/php/throttle.php)
-- Parameters: p_kind; p_name and p_name_limit (p_name NULL: don't count by name);
--   p_ip (text, as INET6_ATON reads it) and p_ip_limit (p_ip NULL: don't count by IP);
--   p_minutes: the window
-- Returns: one row, wait_minutes: 0 = go ahead
-- Errors: none
--
-- The rule (as throttle.php): allowed while fewer than the limit were recorded
-- in the last p_minutes. Otherwise wait whole minutes (at least 1) until the
-- oldest of them is p_minutes old. With both a name and an IP, the longer wait.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `auth_attempts_wait`(
  p_kind enum('signup','password_sent','login_fail'),
  p_name varchar(50),
  p_name_limit int unsigned,
  p_ip varchar(45),
  p_ip_limit int unsigned,
  p_minutes int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'How long before another attempt of one kind is allowed, for a name and/or from an IP, counted in Auth_attempts.'
BEGIN
  DECLARE v_name_wait int unsigned DEFAULT 0;
  DECLARE v_ip_wait int unsigned DEFAULT 0;

  IF p_name IS NOT NULL THEN
    SELECT IF(COUNT(*) >= p_name_limit,
              GREATEST(1, CEIL(TIMESTAMPDIFF(SECOND, NOW(), MIN(a.created) + INTERVAL p_minutes MINUTE) / 60)),
              0)
      INTO v_name_wait
      FROM Auth_attempts a
     WHERE a.kind = p_kind AND a.name = p_name AND a.created > NOW() - INTERVAL p_minutes MINUTE;
  END IF;

  IF p_ip IS NOT NULL THEN
    SELECT IF(COUNT(*) >= p_ip_limit,
              GREATEST(1, CEIL(TIMESTAMPDIFF(SECOND, NOW(), MIN(a.created) + INTERVAL p_minutes MINUTE) / 60)),
              0)
      INTO v_ip_wait
      FROM Auth_attempts a
     WHERE a.kind = p_kind AND a.ip = INET6_ATON(p_ip) AND a.created > NOW() - INTERVAL p_minutes MINUTE;
  END IF;

  SELECT GREATEST(v_name_wait, v_ip_wait) AS wait_minutes;
END
