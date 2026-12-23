-- Rollback of rebuild migration 18: login tokens back to ASCII hex text and
-- Auth_attempts.kind back to VARCHAR(16) ascii. Run as root, with the site
-- stopped (and the old auth.php, which compares hex text, back in place).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Auth_attempts MODIFY `kind` varchar(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL;

ALTER TABLE Remember_tokens
  ADD COLUMN selector_hex char(16) CHARACTER SET ascii COLLATE ascii_general_ci NULL AFTER selector,
  ADD COLUMN validator_hex char(64) CHARACTER SET ascii COLLATE ascii_general_ci NULL AFTER validator_hash;
UPDATE Remember_tokens SET selector_hex = LOWER(HEX(selector)), validator_hex = LOWER(HEX(validator_hash));
ALTER TABLE Remember_tokens
  DROP INDEX `selector`,
  DROP COLUMN selector,
  DROP COLUMN validator_hash,
  CHANGE COLUMN selector_hex `selector` char(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  CHANGE COLUMN validator_hex `validator_hash` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  ADD UNIQUE KEY `selector` (`selector`),
  DEFAULT CHARACTER SET ascii COLLATE ascii_general_ci;

SELECT COUNT(*) AS `tokens`, SUM(selector REGEXP '^[0-9a-f]{16}$' AND validator_hash REGEXP '^[0-9a-f]{64}$') AS `hex again (want all)`
  FROM Remember_tokens;
