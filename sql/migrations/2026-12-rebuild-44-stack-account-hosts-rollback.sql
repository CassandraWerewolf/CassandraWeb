-- Rollback of rebuild migration 44: the six login accounts accept
-- connections from anywhere again ('%'), and root@localhost signs in by
-- password alone. root@'%' isn't made again: the old site never needed it
-- (it signs in as dbuser), and anyone who wants it back must choose its
-- password (CREATE USER root@'%' IDENTIFIED BY '…'; GRANT ALL PRIVILEGES
-- ON *.* TO root@'%' WITH GRANT OPTION).
--
-- Run as root@localhost, inside the db container. Running it again changes
-- nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DELIMITER //
BEGIN NOT ATOMIC
  FOR a IN (SELECT User FROM mysql.global_priv
            WHERE Host = '10.251.0.0/255.255.255.0'
              AND User IN ('cassy_guest', 'cassy_player', 'cassy_staff', 'cassy_admin', 'cassy_jobs', 'cassy_live')) DO
    EXECUTE IMMEDIATE CONCAT('RENAME USER ', QUOTE(a.User), '@''10.251.0.0/255.255.255.0'' TO ', QUOTE(a.User), '@''%''');
  END FOR;

  FOR r IN (SELECT JSON_VALUE(Priv, '$.authentication_string') AS hash FROM mysql.global_priv
            WHERE User = 'root' AND Host = 'localhost'
              AND JSON_VALUE(Priv, '$.plugin') = 'mysql_native_password'
              AND JSON_SEARCH(Priv, 'one', 'unix_socket', NULL, '$.auth_or[*].plugin') IS NOT NULL) DO
    EXECUTE IMMEDIATE CONCAT('ALTER USER root@localhost IDENTIFIED VIA mysql_native_password USING ', QUOTE(r.hash));
  END FOR;
END //
DELIMITER ;

SELECT User, Host FROM mysql.global_priv
WHERE User LIKE 'cassy\_%' OR User = 'root'
ORDER BY User, Host;
