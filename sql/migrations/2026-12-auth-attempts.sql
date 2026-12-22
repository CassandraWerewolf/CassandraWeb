-- Sign-up cooldown (and, later, login limits): recent attempts, by name and by IP.
--
-- signup.php writes a 'signup' row for every password request it accepts (by IP)
-- and a 'password_sent' row each time it sends a password GeekMail (by name).
-- Rows older than one day are deleted as new ones are written, so IPs are kept
-- for one day at most.
--
-- Safe to run before the deploy: the old code never reads this table.
-- To undo: sql/migrations/2026-12-auth-attempts-rollback.sql

CREATE TABLE IF NOT EXISTS Auth_attempts (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind    VARCHAR(16) CHARACTER SET ascii NOT NULL,
  -- same type as Users.name, so names compare the same way (not case-sensitive)
  name    VARCHAR(50) NULL,
  -- INET6_ATON() of the visitor's address (IPv4 or IPv6)
  ip      VARBINARY(16) NULL,
  created DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY kind_name (kind, name, created),
  KEY kind_ip (kind, ip, created),
  KEY created (created)
) ENGINE=InnoDB;
