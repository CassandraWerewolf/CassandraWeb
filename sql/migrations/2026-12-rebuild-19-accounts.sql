-- Rebuild migration 19: the six database accounts of the rebuilt site.
--
-- Todd, 2026-12-23: one account per user level, each limited to the stored
-- procedures its level may run (docs/rebuild/procedures.md, "Accounts").
--
--   cassy_owner@localhost  holds the table rights and is the DEFINER of every
--                          procedure. It can never log in: locked, and its
--                          password hash is 'invalid', which no password matches.
--   cassy_guest@%          logged out, and level 0 (blocked)
--   cassy_player@%         level 3
--   cassy_staff@%          level 2
--   cassy_admin@%          level 1
--   cassy_jobs@%           the jobs service
--
-- The five login accounts get no rights here at all: the procedure deploy step
-- grants EXECUTE on each procedure to the accounts its file header lists. They
-- start locked with the 'invalid' hash too. Todd sets each password himself,
-- which also unlocks it:
--   ALTER USER cassy_player@'%' IDENTIFIED BY '…' ACCOUNT UNLOCK;
--
-- Limits (they cap, they don't reserve):
--   web accounts: 40 connections each (3 API copies with a pool of 10, plus
--                 headroom), statements cut off after 10 seconds.
--   cassy_jobs:   10 connections, 120 seconds.
--
-- '%' accepts a login from any address the database can be reached from
-- (only the stack's own network; it publishes no port). Phase 9 pins that
-- network's address range and narrows the host part to it.
--
-- Accounts live in MariaDB's own user tables, not in the werewolf database,
-- so a dump of werewolf doesn't carry them: a fresh container gets them from
-- sql/werewolf_accounts.sql, and a new server must run this migration (or that
-- file) after restoring a dump. dbuser stays for the old site until cutover.
--
-- Rollback: 2026-12-rebuild-19-accounts-rollback.sql. Run as root, after
-- migration 18. Changes no table.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- 1. Before: none of the six may exist yet (a second run stops here).
DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM mysql.user
              WHERE User IN ('cassy_owner', 'cassy_guest', 'cassy_player',
                             'cassy_staff', 'cassy_admin', 'cassy_jobs')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A cassy_ account already exists: migration 19 has run already.';
  END IF;
END //
DELIMITER ;

-- 2. The owner: table rights on werewolf, never a login.
CREATE USER `cassy_owner`@`localhost`
  IDENTIFIED VIA mysql_native_password USING 'invalid'
  ACCOUNT LOCK;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE TEMPORARY TABLES, EXECUTE
  ON `werewolf`.* TO `cassy_owner`@`localhost`;

-- 3. The login accounts: no rights, locked until Todd sets a password.
CREATE USER `cassy_guest`@`%`  IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 40 MAX_STATEMENT_TIME 10 ACCOUNT LOCK;
CREATE USER `cassy_player`@`%` IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 40 MAX_STATEMENT_TIME 10 ACCOUNT LOCK;
CREATE USER `cassy_staff`@`%`  IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 40 MAX_STATEMENT_TIME 10 ACCOUNT LOCK;
CREATE USER `cassy_admin`@`%`  IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 40 MAX_STATEMENT_TIME 10 ACCOUNT LOCK;
CREATE USER `cassy_jobs`@`%`   IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 10 MAX_STATEMENT_TIME 120 ACCOUNT LOCK;

-- 4. After: six accounts, all locked, with their limits and grants.
-- (MariaDB keeps the lock and the limits as JSON in mysql.global_priv.)
SELECT User, Host,
       JSON_VALUE(Priv, '$.account_locked')       AS `locked`,
       JSON_VALUE(Priv, '$.max_user_connections') AS `connections`,
       JSON_VALUE(Priv, '$.max_statement_time')   AS `statement seconds`,
       JSON_VALUE(Priv, '$.authentication_string') = 'invalid' AS `no password`
  FROM mysql.global_priv WHERE User LIKE 'cassy\_%' ORDER BY User;
SHOW GRANTS FOR `cassy_owner`@`localhost`;
SHOW GRANTS FOR `cassy_guest`@`%`;
SHOW GRANTS FOR `cassy_jobs`@`%`;
