-- Rebuild phase 3, step 1: widen the text columns that are full today.
--
-- The database runs without strict mode (--sql-mode=NO_ENGINE_SUBSTITUTION),
-- so text longer than its column is cut off without a word. Strict mode, which
-- the rebuild turns on, refuses it instead. The audit (bin/rebuild-db-audit.php,
-- section 6b) found these columns holding values at their exact limit, so
-- players' text has been cut in each of them:
--   Players.role_name          27 rows at 50
--   Game_orders.desc           49 rows at 50
--   Game_orders.user_text     197 rows at 255 (the orders players type)
--   Items.name                115 rows at 60
--   Item_templates.name        70 rows at 60
--   Chat_rooms.name            45 rows at 60
--   Exits.name                  2 rows at 60
--   Bio.location                1 row  at 100
-- Fixed-format columns that are full by design (colours, time zone letters,
-- token hashes) stay as they are. None of these columns has an index, and the
-- new widths keep every row well under InnoDB's size limit after the move to
-- utf8mb4 (step 2).
--
-- Each column keeps its type, character set, nullability, default and comment:
-- only the length changes. Text already cut off can't be recovered.
--
-- Run once, after a backup, as root. Safe for the site's code from before the
-- rebuild: it reads and writes these columns as plain text of any length.
-- To undo: 2026-12-rebuild-01-widen-columns-rollback.sql

SET SESSION sql_mode = '';

ALTER TABLE Players        MODIFY role_name varchar(100) DEFAULT NULL;
ALTER TABLE Game_orders    MODIFY `desc` varchar(100) NOT NULL,
                           MODIFY user_text varchar(1000) NOT NULL;
ALTER TABLE Items          MODIFY name varchar(100) NOT NULL;
ALTER TABLE Item_templates MODIFY name varchar(100) NOT NULL;
ALTER TABLE Chat_rooms     MODIFY name varchar(100) NOT NULL;
ALTER TABLE Exits          MODIFY name varchar(100) NOT NULL;
ALTER TABLE Bio            MODIFY location varchar(200) DEFAULT NULL COMMENT 'Location';
