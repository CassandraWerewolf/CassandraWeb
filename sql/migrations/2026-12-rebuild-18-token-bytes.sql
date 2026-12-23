-- Rebuild migration 18: the last three ASCII columns get the type of what they hold.
--
-- Todd, 2026-12-23: store each value as the type of what it really is, and
-- change it now rather than keep an old convention.
--
--   Remember_tokens.selector        CHAR(16) hex text  -> BINARY(8)
--   Remember_tokens.validator_hash  CHAR(64) hex text  -> BINARY(32)
--       They are random bytes (the selector) and a SHA-256 hash (of the
--       validator) written out as lowercase hex, compared case-insensitively
--       (ascii_general_ci). As bytes they take half the room and compare
--       exactly. Every stored value is converted with UNHEX, so every login
--       stays valid: the cookie keeps its hex form, and the code converts.
--       The table's default character set becomes utf8mb4, so a text column
--       added later isn't ASCII by accident.
--   Auth_attempts.kind  VARCHAR(16) ascii -> ENUM('signup','password_sent','login_fail')
--       The three codes the site writes (signup.php, auth.php). An unknown
--       code is now refused instead of stored.
--
-- The old site's queries convert with UNHEX(?) / HEX() (php/auth.php and
-- bin/api_test_lib.php on the rebuild branch).
--
-- Rollback: 2026-12-rebuild-18-token-bytes-rollback.sql. Run as root, with the
-- site stopped, after migration 17.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
SET SESSION foreign_key_checks = 1;

-- 1. Before: every token must be lowercase hex of the right length, and every
--    attempt one of the three codes; the ALTERs below would refuse otherwise.
SELECT (SELECT COUNT(*) FROM Remember_tokens) AS `tokens`,
       (SELECT COUNT(*) FROM Remember_tokens
         WHERE NOT (selector REGEXP '^[0-9a-f]{16}$' AND validator_hash REGEXP '^[0-9a-f]{64}$')) AS `tokens not hex (want 0)`,
       (SELECT COUNT(*) FROM Auth_attempts WHERE kind NOT IN ('signup', 'password_sent', 'login_fail')) AS `unknown attempt kinds (want 0)`;
CREATE TEMPORARY TABLE tokens_before AS SELECT id, selector, validator_hash FROM Remember_tokens;

-- 2. Remember_tokens: add byte columns, fill them, swap them in.
ALTER TABLE Remember_tokens
  ADD COLUMN selector_bytes binary(8) NULL AFTER selector,
  ADD COLUMN validator_bytes binary(32) NULL AFTER validator_hash;
UPDATE Remember_tokens SET selector_bytes = UNHEX(selector), validator_bytes = UNHEX(validator_hash);
ALTER TABLE Remember_tokens
  DROP INDEX `selector`,
  DROP COLUMN selector,
  DROP COLUMN validator_hash,
  CHANGE COLUMN selector_bytes `selector` binary(8) NOT NULL,
  CHANGE COLUMN validator_bytes `validator_hash` binary(32) NOT NULL,
  ADD UNIQUE KEY `selector` (`selector`),
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- 3. Auth_attempts.kind.
ALTER TABLE Auth_attempts MODIFY `kind` enum('signup','password_sent','login_fail') NOT NULL;

-- 4. Check: every token reads back as the same hex.
SELECT COUNT(*) AS `tokens converted`,
       SUM(LOWER(HEX(t.selector)) = b.selector AND LOWER(HEX(t.validator_hash)) = b.validator_hash) AS `read back the same (want all)`
  FROM Remember_tokens t JOIN tokens_before b ON b.id = t.id;
SELECT GROUP_CONCAT(CONCAT(table_name, '.', column_name, ' ', character_set_name)) AS `ASCII columns left (want NULL)`
  FROM information_schema.columns WHERE table_schema = DATABASE() AND character_set_name = 'ascii';
DROP TEMPORARY TABLE tokens_before;
