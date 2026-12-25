-- Rebuild migration 44: the production stack's database accounts (phase 9
-- part B; Todd approved the plan, 2026-12-25).
--
-- 1. The six login accounts (cassy_guest, cassy_player, cassy_staff,
--    cassy_admin, cassy_jobs, cassy_live) accept connections only from the
--    stack's "app" network, 10.251.0.0/24, which docker-compose.prod.yml
--    pins (keep the two in step). RENAME USER keeps each account's password,
--    limits, lock and grants, the procedure grants included.
-- 2. root signs in only on the database's own machine. root@localhost keeps
--    its password and also lets in the container's root user over the
--    database's socket (unix_socket), so the host's tools need no password:
--    cassy-deploy's procedure deploy (a one-off container with the socket
--    volume and no network), cassy-backup and cassy-audit (docker exec).
--    root@'%' is dropped.
--
-- For the production stack only. A development or test database reached
-- through a published port (the VM, this Mac, CI) keeps '%', or its API
-- can't sign in; sql/werewolf_accounts.sql keeps '%' for them, and
-- deploy/new-server.sh runs this file after it.
--
-- Run as root@localhost, inside the db container
-- (docker exec -i <db> mariadb -uroot werewolf < this file), never over TCP:
-- it drops root@'%'. Running it again changes nothing.
-- Rollback: 2026-12-rebuild-44-stack-account-hosts-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DELIMITER //
BEGIN NOT ATOMIC
  -- 1. The login accounts: '%' → the app network.
  FOR a IN (SELECT User FROM mysql.global_priv
            WHERE Host = '%'
              AND User IN ('cassy_guest', 'cassy_player', 'cassy_staff', 'cassy_admin', 'cassy_jobs', 'cassy_live')) DO
    EXECUTE IMMEDIATE CONCAT('RENAME USER ', QUOTE(a.User), '@''%'' TO ', QUOTE(a.User), '@''10.251.0.0/255.255.255.0''');
  END FOR;

  -- 2. root@localhost: its password, or the socket as the container's root
  --    user. Only when it signs in by password alone; anything else is left
  --    as it is.
  FOR r IN (SELECT JSON_VALUE(Priv, '$.authentication_string') AS hash FROM mysql.global_priv
            WHERE User = 'root' AND Host = 'localhost'
              AND JSON_VALUE(Priv, '$.plugin') = 'mysql_native_password'
              AND JSON_SEARCH(Priv, 'one', 'unix_socket', NULL, '$.auth_or[*].plugin') IS NULL) DO
    EXECUTE IMMEDIATE CONCAT('ALTER USER root@localhost IDENTIFIED VIA mysql_native_password USING ',
                             QUOTE(r.hash), ' OR unix_socket');
  END FOR;
END //
DELIMITER ;

DROP USER IF EXISTS `root`@`%`;

SELECT User, Host FROM mysql.global_priv
WHERE User LIKE 'cassy\_%' OR User = 'root'
ORDER BY User, Host;
