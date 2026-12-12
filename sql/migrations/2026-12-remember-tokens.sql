-- PR A1: login tokens replace the password in the cassy_pwd cookie.
--
-- One row per logged-in browser. The __Host-cassy_auth cookie holds "selector.validator";
-- this table keeps the selector and only a SHA-256 hash of the validator, so a copy
-- of the table can't be used to log in.
--
-- Safe to run before the deploy: the old code never reads this table.
-- To undo: DROP TABLE Remember_tokens;

CREATE TABLE IF NOT EXISTS Remember_tokens (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  selector       CHAR(16) NOT NULL,
  validator_hash CHAR(64) NOT NULL,
  -- 1 = "Permanent Login" (cookie kept for a year), 0 = ends with the browser session
  persistent     TINYINT(1) NOT NULL DEFAULT 0,
  expires        DATETIME NOT NULL,
  created        DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY selector (selector),
  KEY user_id (user_id),
  KEY expires (expires)
) ENGINE=InnoDB DEFAULT CHARSET=ascii;
