-- Rebuild migration 20: Schema_procedures, the deploy step's record of what it
-- installed.
--
-- One row per routine in sql/procedures/: its name, kind, file and the SHA-256
-- of its CREATE statement as deployed (the header comments above the
-- statement aren't part of it). The deploy step (npm run db:procedures)
-- re-creates a routine only when that checksum changes or the routine is
-- missing from the database, and writes the row afterwards. Grants aren't
-- recorded here: every run compares them with the file headers' Access lines,
-- so a header change alters grants without re-creating the routine.
--
-- Rollback: 2026-12-rebuild-20-schema-procedures-rollback.sql. Run as root,
-- after migration 19.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

CREATE TABLE `Schema_procedures` (
  `name` varchar(64) NOT NULL,
  `kind` enum('PROCEDURE','FUNCTION') NOT NULL,
  `path` varchar(255) NOT NULL,
  `sha256` binary(32) NOT NULL,
  `deployed_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`name`),
  UNIQUE KEY `path` (`path`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Routines installed from sql/procedures/; rebuild migration 20';

SELECT COUNT(*) AS `Schema_procedures rows (want 0)` FROM Schema_procedures;
