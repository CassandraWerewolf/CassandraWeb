-- The rebuilt site's database accounts (rebuild migration 19 created them on
-- existing databases; docs/rebuild/procedures.md, "Accounts", explains them).
-- A fresh database loads this first, before the schema, data and routines:
-- the views, functions and triggers name cassy_owner as their definer (rebuild
-- migration 45), and MariaDB refuses a view on another view whose definer
-- doesn't exist yet. Accounts aren't part of a werewolf dump, so an empty
-- server restoring a dump runs this first too. All start locked; set a password with
--   ALTER USER cassy_player@'%' IDENTIFIED BY '…' ACCOUNT UNLOCK;

-- The owner: table rights on werewolf, never a login. Every procedure,
-- function, view and trigger runs as it; a trigger also needs the TRIGGER
-- right on its table (rebuild migration 45).
CREATE USER `cassy_owner`@`localhost`
  IDENTIFIED VIA mysql_native_password USING 'invalid'
  ACCOUNT LOCK;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE TEMPORARY TABLES, EXECUTE, TRIGGER
  ON `werewolf`.* TO `cassy_owner`@`localhost`;

-- The login accounts: no rights, locked until Todd sets a password.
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
-- The API's live loop (rebuild migration 24): may run only live_events_after.
CREATE USER `cassy_live`@`%`   IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 40 MAX_STATEMENT_TIME 10 ACCOUNT LOCK;

