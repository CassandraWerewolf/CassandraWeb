-- Undo 2026-12-rebuild-01-widen-columns.sql: put the columns back to their
-- old lengths.
--
-- Run as root. Strict mode is on for this file on purpose: if any row was
-- written longer than the old length after the widening, its ALTER stops with
-- "Data too long" instead of cutting the text. Shorten or remove those rows by
-- hand first if you really want to go back; the statements before the failing
-- one will already have run, and running this file again is safe.

SET SESSION sql_mode = 'STRICT_ALL_TABLES';

ALTER TABLE Players        MODIFY role_name varchar(50) DEFAULT NULL;
ALTER TABLE Game_orders    MODIFY `desc` varchar(50) NOT NULL,
                           MODIFY user_text varchar(255) NOT NULL;
ALTER TABLE Items          MODIFY name varchar(60) NOT NULL;
ALTER TABLE Item_templates MODIFY name varchar(60) NOT NULL;
ALTER TABLE Chat_rooms     MODIFY name varchar(60) NOT NULL;
ALTER TABLE Exits          MODIFY name varchar(60) NOT NULL;
ALTER TABLE Bio            MODIFY location varchar(100) DEFAULT NULL COMMENT 'Location';
